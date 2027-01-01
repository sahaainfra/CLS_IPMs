import {
  apAnswer,
  apCreate,
  apView,
  billEntity,
  billHolds,
  billType,
  directType,
  expenseEvent,
  limitOptionKey,
  matchedEvent,
  matchWords,
  noteEvent,
  noteType,
  payablesFlag as flag,
} from "../../../shared/payables.js";
import { can } from "../../platform/authz/index.js";
import {
  defineEvent,
  emit,
  queuePosting,
} from "../../platform/events/index.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { entries } from "../bud/ledger.js";
import { book } from "../inv/grns.js";
import { linkWatchers } from "../inv/noPo.js";
import { registerMyDaySection } from "../ui/myDaySections.js";
import { atomic, store, today } from "../updates/store.js";
import {
  billLink,
  billOf,
  grniRows,
  instanceOf,
  keepMatch,
  limitOf,
  linesOf,
  linesTable,
  needsFile,
  nextNumber,
  noteOf,
  readBillPage,
  receivedValue,
  rematchReceipt,
  stand,
  table,
  typeOf,
} from "./ap.js";
import { lineTax, countTds } from "./apTax.js";
import { cfoDecides } from "./protocolLimits.js";
// The approval of a supplier bill and what it does: the quantity on the order,
// the cost of a hire, a service or an expense in the budget, the TDS of the
// year and one entry in the books. Nothing passes while the bill is held.
const fields = ["projectId", "docType", "docId", "docNo", "postingDate"];
for (const name of [matchedEvent, expenseEvent, noteEvent])
  defineEvent(name, { module: "ap", fields });
const enabled = (deps, a) =>
  isEnabled(deps.db, flag, deps.config.mode, a.companyId);
const wordOf = (h) => matchWords[h.key]?.label ?? billHolds[h.key] ?? h.key;
export const heldWords = (x) =>
  "Held: " + [...new Set(x.holds.map(wordOf))].join(", ");
function refuseHeld(x) {
  // An order that is not there stops every route, whatever else is wrong.
  check(!x.holds.length, 409, heldWords(x));
}
// ---------- the debit note ----------
/** What the supplier billed above the order, the receipt or the log goes back
 * with a debit note. The person who knows has answered first, and the note is
 * approved with its bill. */
export function makeNote(deps, a, id, body, key) {
  const { g, s, b } = billOf(deps, a, id, apCreate);
  check(b.state === "SUBMITTED", 409, "The bill is not waiting");
  check(!noteOf(s, b.id), 409, "The bill has a debit note already");
  const lines = linesOf(s, b.id),
    x = stand(s, b, lines),
    over = x.match.filter((m) => m.overPaise > 0);
  check(over.length, 409, "The supplier did not bill too much");
  check(
    s.one(
      "SELECT 1 FROM wf_queries WHERE company_id=? AND instance_id=? AND answer IS NOT NULL AND deleted_at IS NULL LIMIT 1",
      s.c,
      instanceOf(s, b).id,
    ),
    409,
    "Ask first. The answer of Procurement or the store goes with the debit note",
  );
  const reason = String(body?.reason ?? "").trim();
  check(
    reason.length >= 10 && reason.length <= 500,
    422,
    "Give the reason in 10 letters or more",
  );
  return atomic(deps.db, () => {
    const rows = over.map((m) => {
        const l = lines.find((r) => r.id === m.lineId),
          t = b.reverse_charge
            ? { cgst: 0, sgst: 0, igst: 0 }
            : lineTax(s, {
                projectId: b.project_id,
                day: b.invoice_date,
                code: l.gst_code,
                taxablePaise: m.overPaise,
                interstate: b.interstate,
              });
        return {
          lineId: l.id,
          description: l.description,
          words: m.words.map((w) => w.key),
          taxablePaise: m.overPaise,
          cgstPaise: t.cgst,
          sgstPaise: t.sgst,
          igstPaise: t.igst,
        };
      }),
      sum = (k) => rows.reduce((n, r) => n + r[k], 0),
      taxable_paise = sum("taxablePaise"),
      cgst_paise = sum("cgstPaise"),
      sgst_paise = sum("sgstPaise"),
      igst_paise = sum("igstPaise");
    s.save("fin_ap_debit_notes", {
      project_id: b.project_id,
      number: nextNumber(g, "APD", key),
      bill_id: b.id,
      reason,
      lines_json: JSON.stringify(rows),
      taxable_paise,
      cgst_paise,
      sgst_paise,
      igst_paise,
      total_paise: taxable_paise + cgst_paise + sgst_paise + igst_paise,
    });
    keepMatch(g, b.id);
    return readBillPage(deps, a, b.id);
  });
}
export function dropNote(deps, a, id) {
  const { g, s, b } = billOf(deps, a, id, apCreate),
    note = noteOf(s, b.id);
  check(note?.state === "DRAFT", 409, "There is no open debit note");
  check(note.created_by === a.userId, 403, "Only the maker can take it back");
  return atomic(deps.db, () => {
    s.save("fin_ap_debit_notes", { state: "CANCELLED" }, note);
    keepMatch(g, b.id);
    return readBillPage(deps, a, b.id);
  });
}
// ---------- the approval ----------
const queue = (g, name, row, payload) => {
  const eventId = emit(g.deps, g.actor, name, payload);
  queuePosting(g.deps, g.actor, {
    ...payload,
    ...row,
    module: "fin",
    eventId,
    eventName: name,
  });
};
function approved(g, b) {
  const { s, deps } = g,
    lines = linesOf(s, b.id),
    x = stand(s, b, lines),
    day = today(deps);
  refuseHeld(x);
  let claimed = 0;
  for (const l of lines) {
    const m = x.match.find((r) => r.lineId === l.id),
      claim = x.claims.get(l.id) ?? 0,
      ok = m.taken.reduce((n, p) => n + p.milli, 0);
    claimed += claim;
    if (b.kind === "GOODS") {
      const line = s.find("inv_grn_lines", l.grn_line_id);
      s.save(
        linesTable,
        {
          claim_paise: claim,
          received_paise: ok && line ? receivedValue(s, line, ok, l) : 0,
        },
        l,
      );
      for (const [i, p] of m.taken.entries())
        if (p.order)
          emit(deps, g.actor, "ap.line.billed", {
            projectId: b.project_id,
            docNo: b.number,
            orderLineId: p.order.id,
            eventId: l.id + ":" + i,
            quantityMilli: p.milli,
            amountPaise: Math.round((p.milli * p.ratePaise) / 1000),
          });
      continue;
    }
    s.save(linesTable, { claim_paise: claim }, l);
    spend(g, b, l, m, l.taxable_paise - claim);
  }
  // The TDS is counted in this step, so two bills of one day never share the
  // same threshold.
  countTds(s, x.tds, {
    projectId: b.project_id,
    partnerCode: b.partner_code,
    source: "BILL",
    id: b.id,
    no: b.number,
    day: b.invoice_date,
    amountPaise: b.taxable_paise - claimed,
    orderId: x.orderId,
  });
  const row = s.find(table, b.id);
  s.save(
    table,
    {
      state: "APPROVED",
      approved_on: day,
      match_json: JSON.stringify({ match: x.match, orderId: x.orderId }),
      tds_json: JSON.stringify(x.tds),
      tds_base_paise: x.tds.basePaise,
      tds_paise: x.tds.tdsPaise,
    },
    row,
  );
  const at = {
    projectId: b.project_id,
    postingDate: day,
    party: b.partner_code,
  };
  queue(g, b.kind === "DIRECT" ? expenseEvent : matchedEvent, {}, {
    ...at,
    docType: typeOf(b),
    docId: b.id,
    docNo: b.number,
    amountPaise: b.total_paise,
  });
  if (x.note) {
    s.save("fin_ap_debit_notes", { state: "APPROVED", approved_on: day }, x.note);
    queue(g, noteEvent, {}, {
      ...at,
      docType: noteType,
      docId: x.note.id,
      docNo: x.note.number,
      amountPaise: x.note.total_paise,
    });
  }
}
// The cost of what is no material goes into the budget with the bill. The
// receipt brought the cost of material.
function spend(g, b, l, m, amountPaise) {
  if (b.place === "HO" || amountPaise <= 0) return;
  const order =
      l.order_line_id && g.s.find("proc_order_lines", l.order_line_id),
    parent =
      order && entries(g).find((e) => e.event_id === order.event_id),
    quantityMilli = l.claim_paise
      ? Math.max(1, Math.min(l.quantity_milli, m.receivedMilli || 1))
      : l.quantity_milli;
  if (parent)
    book(g, {
      name: "bill.vendor.posted",
      eventId: l.id,
      docNo: b.number,
      vendor: b.partner_name,
      parent,
      unit: l.unit,
      quantityMilli,
      amountPaise,
      more: { orderLineId: order.id },
    });
  else {
    if (order)
      emit(g.deps, g.actor, "ap.line.billed", {
        projectId: b.project_id,
        docNo: b.number,
        orderLineId: order.id,
        eventId: l.id,
        quantityMilli,
        amountPaise,
      });
    if (l.wbs_code && l.cost_code)
      emit(g.deps, g.actor, "ap.bill.posted", {
        projectId: b.project_id,
        docNo: b.number,
        eventId: l.id,
        wbsCode: l.wbs_code,
        costCode: l.cost_code,
        budgetLine: l.budget_line_id,
        vendor: b.partner_name,
        amountPaise,
      });
  }
}
// Who decides a bill. A direct expense bill follows the dated limit of the
// approval protocol, a bill on an order the option of the Accounts settings.
const bandOf = (s, b) => ({
  cfo:
    typeOf(b) === directType
      ? cfoDecides(s, directType, b.total_paise, limitOptionKey, b.project_id)
      : b.total_paise >= limitOf(s, b.project_id),
  place: b.place,
});
const resolver = (deps, type) => ({
  chain: type,
  // A direct expense bill has no order behind it: every step asks for the code
  // of the person's own authenticator.
  stepUp: type === directType,
  canView: (a, id, projectId) => {
    const b = store(deps, a).find(table, id);
    return (
      enabled(deps, a) &&
      b?.project_id === projectId &&
      typeOf(b) === type &&
      (can(a, apView, { projectId }) || can(a, apAnswer, { projectId }))
    );
  },
  submitContext(a, _projectId, id) {
    const s = store(deps, a),
      b = s.find(table, id);
    return bandOf(s, b);
  },
  resubmitContext(a, d) {
    const s = store(deps, a),
      b = s.find(table, d.doc_id);
    return bandOf(s, b);
  },
  resubmitAmount(a, d) {
    const s = store(deps, a),
      b = s.find(table, d.doc_id);
    needsFile(s, b);
    return b.total_paise;
  },
  beforeAction(a, d, _task, action) {
    const s = store(deps, a),
      b = s.find(table, d.doc_id);
    if (action !== "approve") return;
    check(b.created_by !== a.userId, 403, "The maker cannot approve");
    const x = stand(s, b);
    check(
      x.note?.created_by !== a.userId,
      403,
      "The person who made the debit note cannot approve the bill",
    );
    refuseHeld(x);
  },
  details(d) {
    const s = store(deps, { companyId: d.company_id }),
      b = s.find(table, d.doc_id);
    return {
      bill: [
        b.partner_name,
        b.invoice_no,
        b.invoice_date,
        ...linesOf(s, b.id).map((l) => l.description),
      ],
    };
  },
  card(d) {
    const s = store(deps, { companyId: d.company_id }),
      b = s.find(table, d.doc_id);
    return {
      vendor: b.partner_name,
      note: b.invoice_no,
      link: billLink(b),
    };
  },
  onDecision(a, d) {
    const s = store(deps, a),
      b = s.find(table, d.doc_id),
      g = { deps, actor: a, s, projectId: b.project_id };
    if (d.status === "APPROVED") {
      check(b.total_paise === d.amount, 409, "The bill amount changed");
      if (b.state !== "APPROVED") approved(g, b);
      return;
    }
    if (b.state !== d.status) s.save(table, { state: d.status }, b);
    if (d.status === "SUBMITTED") return;
    s.finish("fin-ap-po:" + b.id);
    if (["REJECTED", "WITHDRAWN"].includes(d.status)) {
      const note = noteOf(s, b.id);
      if (note) s.save("fin_ap_debit_notes", { state: "CANCELLED" }, note);
    }
  },
});
export const payableResolvers = (deps) => ({
  [billType]: resolver(deps, billType),
  [directType]: resolver(deps, directType),
});
// ---------- the photo of the invoice ----------
export const payableFiles = (deps) => ({
  [billEntity](a, id) {
    const s = store(deps, a),
      b = s.find(table, id);
    if (!b) return null;
    const at = { projectId: b.project_id },
      own =
        b.created_by === a.userId &&
        can(a, apCreate, at) &&
        ["DRAFT", "RETURNED"].includes(b.state);
    return {
      projectId: b.project_id,
      name: b.number,
      link: billLink(b),
      // The amounts are printed on the paper.
      canView: enabled(deps, a) && can(a, apView, at),
      canAttach: own,
      canRemove: own,
    };
  },
});
// ---------- the order of a receipt came ----------
// The bills that waited for it are matched again in the same step.
linkWatchers.add((g, grnId) => {
  if (enabled(g.deps, g.actor)) rematchReceipt(g.deps, g.actor, grnId);
});
// ---------- My day ----------
registerMyDaySection("fin-payables", (deps, a, projectId) => {
  if (
    !enabled(deps, a) ||
    !can(a, apCreate, { projectId }) ||
    !a.roles.some((r) => ["ACC", "ACCMGR"].includes(r.code))
  )
    return null;
  const s = store(deps, a),
    rows = grniRows(s, [projectId], today(deps)).filter((r) => r.old);
  return {
    permission: apView,
    title: "Received, not billed",
    count: rows.length,
    link:
      "/finance/payables?" +
      new URLSearchParams({ project: projectId, q: "grni" }),
    rows: rows.slice(0, 20).map((r) => ({
      id: "grni:" + r.id,
      title: r.grnNo + " · " + r.item,
      detail: r.supplier,
      project: projectId,
      link:
        "/finance/payables?" +
        new URLSearchParams({ project: projectId, q: "grni" }),
    })),
  };
});
