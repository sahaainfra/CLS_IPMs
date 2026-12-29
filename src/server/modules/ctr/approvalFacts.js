import { departments } from "../../../shared/closure.js";
import { debitKinds } from "../../../shared/debitNotes.js";
import {
  advanceType,
  certificateType,
  closeType,
  debitNoteType,
  materialType,
  measurementType,
  noDuesType,
  openingType,
  releaseType,
  retentionType,
  subBillType,
  subRegType,
  workComparisonType,
  workOrderType,
} from "../../../shared/subcontracts.js";
import {
  changeType,
  firmChangeType,
  subPapers as papers,
} from "../../../shared/subApprovals.js";
import { waiverType } from "../../../shared/labour.js";
import { today } from "../updates/store.js";
import { departmentFacts, orderScope } from "./closureFacts.js";
import { holdWords } from "./payCheck.js";
import { readOrder } from "./workOrders.js";
// What decides on each subcontract paper, in the few facts of its card. Each
// fact is a name with an amount, a quantity, a day or words. A reader without
// the right to amounts gets the rest.
const read = (json) => JSON.parse(json || "{}");
const text = (label, words) => ({ label, text: words });
const money = (label, paise) => ({ label, paise });
const day = (label, on) => ({ label, day: on });
const amount = (label, milli, unit, of) => ({ label, milli, unit, ...of });
const itemsOf = (s, id) =>
  s.all(
    "SELECT * FROM ctr_work_order_items WHERE company_id=? AND work_order_id=? AND deleted_at IS NULL ORDER BY position",
    s.c,
    id,
  );
// The words of the budget gate. Anything but "within" comes first.
const gateOf = (words) =>
  [...new Set(words.filter(Boolean))]
    .sort((a, b) => /^Within/.test(a) - /^Within/.test(b))
    .join(" · ") || null;
// What stays between the order and its reference: the client rate, or the
// budget where the client does not pay item by item. The page of the order
// reads the same lines.
function marginOf(items, amountPaise) {
  const known = items.filter((l) => l.marginPaise != null);
  if (!known.length) return null;
  const paise = known.reduce((n, l) => n + l.marginPaise, 0);
  return {
    paise,
    bp: Math.round((paise * 10000) / (amountPaise + paise || 1)),
  };
}
const margin = (m) =>
  m
    ? { label: "Margin", paise: m.paise, bp: m.bp }
    : text("Margin", "No rate to compare");
// "Boring for piles + 1": the first line of a paper and how many follow.
const first = (rows, name) =>
  rows.length
    ? name(rows[0]) + (rows.length > 1 ? " + " + (rows.length - 1) : "")
    : null;
const facts = {
  [subRegType](g, q) {
    const f = read(q.proposal);
    return {
      words: (f.trades ?? []).join(", ") || null,
      parts: [text("Class", f.class ?? "Not given")],
    };
  },
  [firmChangeType](g, q) {
    return { words: q.reason || null, parts: [text("Change", q.kind)] };
  },
  [workComparisonType](g, c) {
    const { snapshot: x = {} } = read(c.work_choice);
    return {
      firm: x.chosen,
      words: first(x.lines ?? [], (l) => l.description),
      gate: gateOf((x.gates ?? []).map((l) => l.words)),
      parts: [
        money("Order value", c.amount_paise),
        x.marginPaise == null
          ? margin(null)
          : {
              ...money("Margin", x.marginPaise),
              ...(x.clientPaise && {
                bp: Math.round((x.marginPaise * 10000) / x.clientPaise),
              }),
            },
      ],
    };
  },
  [workOrderType](g, o) {
    const items = itemsOf(g.s, o.id),
      { why } = read(o.order_detail);
    return {
      words: /^Beyond /.test(why ?? "") ? why : o.title,
      gate: gateOf(items.map((l) => l.gate_words)),
      parts: [
        money("Order value", o.amount_paise),
        margin(
          marginOf(readOrder(g.deps, g.actor, o.id).items, o.amount_paise),
        ),
      ],
    };
  },
  [changeType](g, r) {
    const { before, after, gates = [] } = read(r.data),
      changed = after.items.flatMap((l) => {
        const was = before.items.find((x) => x.id === l.id);
        return was?.quantityMilli === l.quantityMilli &&
          was?.ratePaise === l.ratePaise
          ? []
          : [{ ...l, was: was?.quantityMilli ?? 0 }];
      }),
      [l] = changed;
    return {
      words: r.reason,
      gate: gateOf(gates.map((x) => x?.result)),
      parts: [
        money("Change of the value", r.change_paise),
        ...(l
          ? [amount(l.description, l.quantityMilli, l.unit, { from: l.was })]
          : [day("Ends on", after.endsOn)]),
      ],
    };
  },
  [openingType](g, o) {
    return {
      words: o.title,
      parts: [
        money("Order value", o.amount_paise),
        money("Retention held", o.retention_held_paise),
        money(
          "Advance to recover",
          o.advance_paid_paise - o.advance_recovered_paise,
        ),
      ],
    };
  },
  [measurementType](g, m, step) {
    // The Project Manager measures again without the quantity in view.
    if (step?.role === "PM")
      return {
        words: m.location,
        parts: [text("Test-check", "Measure without seeing the quantity")],
      };
    const rows = g.s.all(
      "SELECT * FROM ctr_measurement_lines WHERE company_id=? AND measurement_id=? AND deleted_at IS NULL ORDER BY position",
      g.s.c,
      m.id,
    );
    return {
      words: m.location,
      parts: rows.slice(0, 3).map((l) =>
        amount(l.description, l.quantity_milli, l.unit, {
          total: l.previous_milli + l.quantity_milli,
          limit: l.limit_milli,
        }),
      ),
      more: Math.max(0, rows.length - 3),
    };
  },
  [subBillType](g, b) {
    const x = read(b.bill_json);
    return {
      words: first(x.items ?? [], (l) => l.description),
      hold: holdOf(g, b),
      parts: [
        money("Gross", b.gross_paise),
        ...(x.adds ? [money("GST", x.adds)] : []),
        money("Deductions", -(x.cuts ?? 0)),
        { ...money("Net payable", b.net_paise), total: true },
      ],
      // Finance accepts a difference with the invoice on the bill itself.
      open:
        (x.comparison ?? []).some((l) => l.open) ||
        (!!x.registered && !(b.invoice_no && b.invoice_on)),
    };
  },
  [advanceType](g, a) {
    const bg = a.guarantee_id && g.s.find("ctr_sub_guarantees", a.guarantee_id);
    return {
      parts: [
        money("Advance", a.amount_paise),
        text(
          "Guarantee",
          bg ? bg.bank + " •••• " + bg.last_four : "No guarantee",
        ),
        ...(bg
          ? [
              money("Guarantee amount", bg.amount_paise),
              day("Valid to", bg.valid_to),
            ]
          : []),
      ],
    };
  },
  [debitNoteType](g, n) {
    return {
      words: n.words,
      answer: n.answer_words
        ? { by: n.answered_by, words: n.answer_words }
        : null,
      parts: [
        text("Reason", debitKinds[n.kind]?.label ?? "Other"),
        money("Amount", n.amount_paise),
      ],
    };
  },
  [materialType](g, a) {
    const rows = g.s
      .all(
        "SELECT * FROM ctr_material_account_lines WHERE company_id=? AND account_id=? AND deleted_at IS NULL ORDER BY excess_milli DESC",
        g.s.c,
        a.id,
      )
      .map((l) => ({ ...l, ...read(l.snapshot) }));
    const over = rows.filter((l) => l.excess_milli > 0);
    return {
      words: first(over.length ? over : rows, (l) => l.name),
      parts: [
        ...over
          .slice(0, 2)
          .map((l) => amount("Excess", l.excess_milli, l.unit)),
        ...(over.length ? [] : [text("Excess", "Nothing in excess")]),
        money("To recover", a.recovery_paise),
      ],
    };
  },
  [retentionType](g, r) {
    const x = read(r.checklist);
    return {
      words: x.part && x.part !== "Work order" ? x.part : r.reason,
      parts: [
        money(
          r.kind === "SECURITY"
            ? "Security to release"
            : "Retention to release",
          r.amount_paise,
        ),
        day("Due on", r.due_on),
        ...(x.noDues?.needed
          ? [text("No dues", x.noDues.approved ? "Approved" : "Not approved")]
          : []),
      ],
    };
  },
  [noDuesType](g, p, step) {
    const own = departments[step?.code],
      said = Object.values(read(p.data).answers ?? {}),
      owed = said.reduce((n, x) => n + (x.amountPaise ?? 0), 0);
    if (!own)
      return {
        parts: [
          text("Departments answered", String(said.length)),
          owed ? money("To recover", owed) : text("To recover", "Nil"),
        ],
      };
    const found = departmentFacts(
      orderScope(g.deps, g.actor, p.work_order_id),
      step.code,
    );
    return {
      words: own.covers,
      parts: [text("Open items", found.length ? String(found.length) : "Nil")],
    };
  },
  [closeType](g) {
    return {
      parts: [
        money("Order value", g.o.amount_paise),
        ...(g.o.ends_on ? [day("Ends on", g.o.ends_on)] : []),
      ],
    };
  },
  [waiverType](g, w) {
    return {
      words: w.reason,
      parts: [
        text("Month", w.period),
        ...(w.ends_on ? [day("Until", w.ends_on)] : []),
      ],
    };
  },
};
facts[releaseType] = facts[workOrderType];
facts[certificateType] = facts[closeType];
// Why the payment waits, from the register and from the monthly papers.
function holdOf(g, b) {
  return (
    [
      b.hold_words,
      holdWords(
        {
          deps: g.deps,
          actor: g.actor,
          s: g.s,
          projectId: b.project_id,
          day: today(g.deps),
        },
        g.firm,
      ),
    ]
      .filter(Boolean)
      .join(" · ") || null
  );
}
const parentOf = (docType, row) =>
  papers[docType].entity === "ctr_work_orders" ? row.id : row.work_order_id;
// The firm and the facts of one paper. `sums` is the right to its amounts.
export function factsOf({ deps, actor, s }, docType, id, step, sums) {
  const row = s.find(papers[docType].entity, id),
    order = parentOf(docType, row),
    o = order ? s.find("ctr_work_orders", order) : null,
    firmId = o?.subcontractor_id ?? row.subcontractor_id,
    firm = firmId ? s.find("ctr_subcontractors", firmId) : null,
    g = {
      deps,
      actor,
      s,
      projectId: row.project_id,
      day: today(deps),
      o,
      firm,
    },
    out = facts[docType](g, row, step);
  return {
    ...out,
    order: o && o.id !== row.id ? o.reference : null,
    firm:
      out.firm ??
      (firm ? s.find("mdm_catalog", firm.partner_id)?.name : null) ??
      null,
    parts: out.parts.filter((x) => sums || x.paise === undefined),
  };
}
// The firm of an approved bill and why its payment waits.
export function heldBill({ deps, actor, s }, b) {
  const o = s.find("ctr_work_orders", b.work_order_id),
    firm = s.find("ctr_subcontractors", o.subcontractor_id);
  return {
    firm: s.find("mdm_catalog", firm.partner_id).name,
    hold: holdOf({ deps, actor, s, firm }, b),
  };
}
