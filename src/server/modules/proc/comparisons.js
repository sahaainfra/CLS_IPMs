import { workDocument, scope, workList, workEnabled } from "./workRfqs.js";
import {
  createStatement,
  choose,
  submit,
  statement,
  printStatement,
} from "./workComparisons.js";
import { todayIST } from "../../../shared/today.js";
import {
  comparisonCreate,
  comparisonType,
  comparisonView,
  comparisonsPath,
  landedRate,
  orderCreate,
  orderFlag,
  orderStates,
  orderView,
  rfqFlag as flag,
} from "../../../shared/procurement.js";
import { cash } from "../../../shared/rupees.js";
import { qty } from "../../../shared/print/format.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { gate } from "../bud/ledger.js";
import { lastRates } from "./rates.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { taxBook } from "../mdm/tax.js";
import { store, today } from "../updates/store.js";
import { cardLink, cardScope, gateOfLines } from "./cards.js";
import { longDay, paper } from "./print.js";
import { indentLinesOf, live, usualCredit } from "./rfqs.js";
import { offerGst, ordersOf } from "./orders.js";
import { chooseProject, nextNumber, procScope, protocolOf } from "./service.js";
import { exceptionsOf } from "./rfqTerms.js";
const editable = ["DRAFT", "RETURNED"];
const amountOf = (milli, ratePaise) => Math.round((milli * ratePaise) / 1000);
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
// Each line of the request with its quotations in the order of the landed rate.
function ranked(g, rfqId) {
  const quotes = live(g, "proc_quotes", "rfq_id", rfqId).map((q) => ({
    q,
    vendor: g.s.find("mdm_catalog", q.vendor_id),
    lines: live(g, "proc_quote_lines", "quote_id", q.id),
  }));
  return live(g, "proc_rfq_lines", "rfq_id", rfqId).map((line) => {
    const offers = quotes
        .flatMap(({ q, vendor, lines }) =>
          lines
            .filter((l) => l.rfq_line_id === line.id)
            .map((l) => ({ q, vendor, l })),
        )
        .sort((a, b) => a.l.landed_paise - b.l.landed_paise),
      indents = indentLinesOf(g, line.id),
      budget = sum(indents, "amount_paise");
    return {
      line,
      indents,
      // The amount the indents took, for one unit.
      budgetRate: budget
        ? Math.round((budget * 1000) / line.quantity_milli)
        : null,
      offers: offers.map((o) => ({
        ...o,
        rank:
          1 + offers.filter((x) => x.l.landed_paise < o.l.landed_paise).length,
      })),
    };
  });
}
const chosenOf = (g, id) =>
  live(g, "proc_comparison_lines", "comparison_id", id);
// What the budget would say about the order. The indent's own amount goes back
// to the budget when the order takes it, so only the rest is asked.
function gateLine(g, { line, indents, offers }, chosen) {
  const amount = chosen.reduce((n, c) => {
    const { l } = offers.find((o) => o.l.id === c.quote_line_id);
    return n + amountOf(c.quantity_milli, l.landed_paise);
  }, 0);
  let result = "Allowed",
    words = "Within budget";
  for (const x of indents) {
    const part = Math.round((amount * x.quantity_milli) / line.quantity_milli),
      extra = part - x.amount_paise;
    const answer = gate(
      g,
      {
        stage: "PO",
        wbsCode: x.wbs_code,
        costCode: x.cost_code,
        item: x.description,
        // The budget answers a question about money, however small.
        amountPaise: Math.max(extra, 1),
      },
      false,
      false,
    );
    const rev = answer.reference?.split(" · ").at(-1);
    if (extra <= 0 || answer.result === "Within budget") {
      if (rev && result === "Allowed") words = "Within budget · " + rev;
      continue;
    }
    result = answer.decision;
    words = !answer.found
      ? answer.result + (rev ? " · " + x.description + " is not in " + rev : "")
      : `The order will need ${answer.open ? "Rev " + answer.open.revision : "a budget revision"}: ${cash(extra - answer.balance)} more than ${rev} has`;
    break;
  }
  return { gate_result: result, gate_words: words };
}
function keepGate(g, comparison) {
  const chosen = chosenOf(g, comparison.id);
  for (const row of ranked(g, comparison.rfq_id)) {
    const own = chosen.filter((c) => c.rfq_line_id === row.line.id);
    if (!own.length) continue;
    const told = gateLine(g, row, own);
    for (const c of own)
      if (
        c.gate_words !== told.gate_words ||
        c.gate_result !== told.gate_result
      )
        g.s.save(
          "proc_comparison_lines",
          told,
          g.s.find("proc_comparison_lines", c.id),
        );
  }
}
const total = (g, id) =>
  chosenOf(g, id).reduce(
    (n, c) =>
      n +
      amountOf(
        c.quantity_milli,
        g.s.find("proc_quote_lines", c.quote_line_id).landed_paise,
      ),
    0,
  );
export function createComparison(deps, actor, rfqId, key) {
  const work = workDocument(deps, actor, rfqId, false);
  if (work) {
    const g = scope(deps, actor, work.project_id, comparisonCreate);
    return createStatement(g, work, key);
  }
  check(actor?.userId, 401, "Sign in required");
  const rfq = store(deps, actor).one(
    "SELECT * FROM proc_rfqs WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL",
    actor.companyId,
    String(rfqId),
    String(rfqId),
  );
  check(rfq, 404, "Request unavailable");
  const g = procScope(deps, actor, rfq.project_id, comparisonCreate, flag);
  check(rfq.state === "CLOSED", 409, "Close the request first");
  check(!openComparison(g, rfq.id), 409, "This request has a statement");
  const id = g.s.save("proc_comparisons", {
    project_id: g.projectId,
    reference: nextNumber(g, "CS", key),
    rfq_id: rfq.id,
    state: "DRAFT",
  });
  for (const { line, offers } of ranked(g, rfq.id))
    if (offers.length)
      g.s.save("proc_comparison_lines", {
        project_id: g.projectId,
        comparison_id: id,
        rfq_line_id: line.id,
        quote_line_id: offers[0].l.id,
        quantity_milli: line.quantity_milli,
        rank: 1,
      });
  settle(g, id);
  return oneComparison(deps, actor, id);
}
// The statement of a request that is not refused or withdrawn.
export const openComparison = (g, rfqId) =>
  g.s.one(
    "SELECT id,reference FROM proc_comparisons WHERE company_id=? AND rfq_id=? AND deleted_at IS NULL AND state NOT IN ('REJECTED','WITHDRAWN')",
    g.s.c,
    rfqId,
  );
function settle(g, id) {
  g.s.save(
    "proc_comparisons",
    { amount_paise: total(g, id) },
    g.s.find("proc_comparisons", id),
  );
  keepGate(g, g.s.find("proc_comparisons", id));
}
// A statement with the right asked for. Another project's answers 403.
function comparisonScope(deps, actor, id, right) {
  check(actor?.userId, 401, "Sign in required");
  const comparison = store(deps, actor).one(
    "SELECT * FROM proc_comparisons WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL",
    actor.companyId,
    String(id),
    String(id),
  );
  check(comparison, 404, "Statement unavailable");
  return {
    g: procScope(deps, actor, comparison.project_id, right, flag),
    comparison,
  };
}
function making(deps, actor, id) {
  const found = comparisonScope(deps, actor, id, comparisonCreate);
  check(
    found.comparison.created_by === found.g.s.me,
    403,
    "Only the person who made the statement can change it",
  );
  check(
    editable.includes(found.comparison.state),
    409,
    "Only a draft or a statement sent back can be changed",
  );
  return found;
}
// Saves the chosen vendors of every line. A line may be split between vendors.
export function chooseVendors(deps, actor, id, b) {
  const work = workDocument(deps, actor, id, true);
  if (work) {
    const g = scope(deps, actor, work.project_id, comparisonCreate);
    return choose(g, work, b);
  }
  const { g, comparison } = making(deps, actor, id);
  check(b?.version === comparison.version, 409, "Record changed");
  check(
    Array.isArray(b.lines) && b.lines.length > 0 && b.lines.length <= 500,
    422,
    "Choose a vendor for each line",
  );
  const rows = ranked(g, comparison.rfq_id).filter((r) => r.offers.length),
    old = chosenOf(g, comparison.id),
    kept = new Set();
  check(
    b.lines.every((c) => rows.some((r) => r.line.id === c?.lineId)),
    422,
    "Line unavailable",
  );
  for (const { line, offers } of rows) {
    const own = b.lines.filter((c) => c.lineId === line.id);
    check(own.length, 422, "Choose a vendor for each line");
    check(
      new Set(own.map((c) => c.quoteLineId)).size === own.length,
      422,
      "A vendor is there twice",
    );
    check(
      own.every(
        (c) => Number.isSafeInteger(c.quantityMilli) && c.quantityMilli > 0,
      ) && sum(own, "quantityMilli") === line.quantity_milli,
      422,
      "The quantities must add up to the line",
    );
    for (const c of own) {
      const offer = offers.find((o) => o.l.id === c.quoteLineId);
      check(offer, 422, "Choose a vendor of this request");
      const reason = typeof c.reason === "string" ? c.reason.trim() : "";
      check(reason.length <= 500, 422, "The text is too long");
      check(
        offer.rank === 1 || reason.length >= 10,
        422,
        "Not the lowest: give the reason in 10 letters or more",
      );
      const before = old.find(
        (x) => x.rfq_line_id === line.id && x.quote_line_id === offer.l.id,
      );
      if (before) kept.add(before.id);
      g.s.save(
        "proc_comparison_lines",
        {
          project_id: g.projectId,
          comparison_id: comparison.id,
          rfq_line_id: line.id,
          quote_line_id: offer.l.id,
          quantity_milli: c.quantityMilli,
          rank: offer.rank,
          reason: offer.rank === 1 ? null : reason,
        },
        before,
      );
    }
  }
  for (const c of old)
    if (!kept.has(c.id))
      g.s.save(
        "proc_comparison_lines",
        { deleted_at: new Date(deps.clock?.() ?? Date.now()).toISOString() },
        c,
      );
  settle(g, comparison.id);
  return oneComparison(deps, actor, comparison.id);
}
export function submitComparison(deps, actor, id, key) {
  const work = workDocument(deps, actor, id, true);
  if (work) {
    const g = scope(deps, actor, work.project_id, comparisonCreate);
    return submit(g, work, key);
  }
  const { g, comparison } = making(deps, actor, id),
    flow = workflow(deps);
  // The budget is asked again, so that the approvers read today's words.
  settle(g, comparison.id);
  const now = g.s.find("proc_comparisons", comparison.id);
  check(now.amount_paise > 0, 422, "Choose a vendor for each line");
  if (now.state === "RETURNED") {
    const { instanceId } = flow.protocol(actor, {
      docType: comparisonType,
      docId: now.id,
    });
    flow.transition(actor, instanceId, "resubmit", {}, key);
  } else {
    g.s.save("proc_comparisons", { state: "SUBMITTED" }, now);
    flow.submit(
      actor,
      {
        docType: comparisonType,
        docId: now.id,
        docNo: now.reference,
        projectId: now.project_id,
        amount: now.amount_paise,
      },
      key,
    );
  }
  return oneComparison(deps, actor, now.id);
}
const summary = (g, c) => {
  const rows = ranked(g, c.rfq_id),
    chosen = chosenOf(g, c.id);
  const names = (list) => [...new Set(list.map((o) => o.vendor.name))];
  return {
    id: c.id,
    reference: c.reference,
    project: c.project_id,
    madeOn: todayIST(c.created_at),
    items: rows.map((r) => r.line.description),
    lowest: names(rows.flatMap((r) => r.offers.slice(0, 1))),
    chosen: names(
      rows.flatMap((r) =>
        r.offers.filter((o) => chosen.some((x) => x.quote_line_id === o.l.id)),
      ),
    ),
    notLowest: chosen.some((x) => x.rank > 1),
    amountPaise: c.amount_paise,
    state: c.state,
    label: orderStates[c.state],
    waitingWith: protocolOf(g, comparisonType, c)?.waitingWith?.names ?? [],
  };
};
export function listComparisons(
  deps,
  actor,
  { projectId = "all", status, kind, page, size } = {},
) {
  if (kind === "WORK")
    return workList(deps, actor, { projectId, status, page, size }, true);
  check(actor?.userId, 401, "Sign in required");
  const { projects } = chooseProject(deps, actor, projectId, comparisonView),
    chosen = projects.filter(
      (p) => projectId === "all" || p.code === projectId,
    );
  check(chosen.length, 403, "Procurement access denied");
  check(
    !status || Object.hasOwn(orderStates, status),
    422,
    "Choose a status of the list",
  );
  return {
    workEnabled: chosen.some((p) => workEnabled(deps, actor, p.code)),
    projects,
    rows: chosen
      .flatMap(({ code }) => {
        const g = procScope(deps, actor, code, comparisonView, flag);
        return live(g, "proc_comparisons", "project_id", code)
          .filter((c) => !c.work_choice)
          .map((c) => summary(g, c));
      })
      .filter((r) => !status || r.state === status)
      .sort((a, b) => b.reference.localeCompare(a.reference)),
  };
}
// The orders that were made from an approved statement, or the way to make them.
function ordering(g, c) {
  const may = (right) => can(g.actor, right, { projectId: g.projectId });
  if (
    c.state !== "APPROVED" ||
    !isEnabled(g.deps.db, orderFlag, g.deps.config.mode, g.s.c)
  )
    return { orders: [], canOrder: false };
  const orders = ordersOf(g, c.id);
  return {
    orders: may(orderView) ? orders : [],
    canOrder: !orders.length && may(orderCreate),
  };
}
export function oneComparison(deps, actor, id) {
  const work = workDocument(deps, actor, id, true);
  if (work) {
    const g = scope(deps, actor, work.project_id, comparisonView);
    return statement(g, work);
  }
  const { g, comparison: c } = comparisonScope(deps, actor, id, comparisonView),
    { s } = g,
    rfq = s.find("proc_rfqs", c.rfq_id),
    { current } = taxBook(s, g.projectId, today(deps)),
    credit = usualCredit(g),
    chosen = chosenOf(g, c.id),
    open = [...editable, "SUBMITTED"].includes(c.state),
    edit =
      editable.includes(c.state) &&
      c.created_by === s.me &&
      can(actor, comparisonCreate, { projectId: g.projectId });
  return {
    ...summary(g, c),
    version: c.version,
    rfq: { id: rfq.id, reference: rfq.reference, reason: rfq.few_reason },
    canEdit: edit,
    sent: c.state !== "DRAFT",
    // What each vendor does not accept of the terms that the order will have.
    termsAsked: !!rfq.terms_json,
    exceptions: rfq.terms_json
      ? live(g, "proc_quotes", "rfq_id", rfq.id).map((q) => ({
          vendorId: q.vendor_id,
          vendor: s.find("mdm_catalog", q.vendor_id).name,
          exceptions: exceptionsOf(g, rfq, q.id),
        }))
      : [],
    ...ordering(g, c),
    lines: ranked(g, c.rfq_id).map((row) => {
      const { line, indents, budgetRate, offers } = row,
        own = chosen.filter((x) => x.rfq_line_id === line.id),
        amount = own.reduce(
          (n, x) =>
            n +
            amountOf(
              x.quantity_milli,
              offers.find((o) => o.l.id === x.quote_line_id).l.landed_paise,
            ),
          0,
        ),
        budgetPaise = sum(indents, "amount_paise"),
        // A page that is only opened asks the budget again and saves nothing.
        told = !own.length ? null : open ? gateLine(g, row, own) : own[0];
      return {
        id: line.id,
        item: line.description,
        quantityMilli: line.quantity_milli,
        unit: line.unit,
        indents: indents.map((x) => ({
          id: x.indent_id,
          reference: x.reference,
          wbsCode: x.wbs_code,
        })),
        budgetRatePaise: budgetRate,
        lastRatePaise:
          (line.item_id && lastRates(g, line.item_id, 1)[0]?.ratePaise) || null,
        amountPaise: amount,
        // Below nought: the choice is cheaper than the budget.
        differencePaise: budgetRate === null ? null : amount - budgetPaise,
        gateResult: told?.gate_result ?? null,
        gateWords: told?.gate_words ?? null,
        offers: offers.map(({ q, vendor, l, rank }) => {
          const pick = own.find((x) => x.quote_line_id === l.id),
            usual = credit(vendor.id);
          return {
            quoteLineId: l.id,
            vendor: vendor.name,
            vendorId: vendor.id,
            ratePaise: l.rate_paise,
            freightPaise: l.freight_paise,
            otherPaise: l.other_paise,
            landedPaise: landedRate({
              ratePaise: l.rate_paise,
              freightPaise: l.freight_paise,
              otherPaise: l.other_paise,
            }),
            gstCode: l.gst_code,
            gstRate: current.get(l.gst_code)?.rate ?? null,
            creditDays: q.credit_days,
            shorterCredit: usual !== null && q.credit_days < usual,
            deliveryDays: q.delivery_days,
            validTo: q.valid_to,
            rank,
            overBudgetPaise:
              budgetRate === null ? null : l.landed_paise - budgetRate,
            chosenMilli: pick?.quantity_milli ?? 0,
            reason: pick?.reason ?? null,
          };
        }),
      };
    }),
  };
}
export async function comparisonPdf(deps, actor, id, q) {
  const work = workDocument(deps, actor, id, true);
  if (work) {
    const g = scope(deps, actor, work.project_id, comparisonView);
    return printStatement(g, work, q);
  }
  const { g, comparison } = comparisonScope(deps, actor, id, comparisonView),
    c = oneComparison(deps, actor, id),
    lines = c.lines.flatMap((l) =>
      l.offers.map((o) => ({
        item: [
          { t: l.item, bold: true },
          { t: qty(l.quantityMilli) + " " + l.unit, soft: true },
        ],
        vendor: o.vendor,
        rate: o.ratePaise,
        extra: o.freightPaise + o.otherPaise,
        landed: o.landedPaise,
        budget: l.budgetRatePaise,
        credit: o.creditDays + " / " + o.deliveryDays,
        rank: "L" + o.rank,
        chosen: o.chosenMilli ? qty(o.chosenMilli) : "",
        amount: o.chosenMilli
          ? amountOf(o.chosenMilli, o.landedPaise)
          : undefined,
      })),
    ),
    remarks = c.lines.flatMap((l) => [
      l.gateWords && l.item + ": " + l.gateWords,
      ...l.offers.map((o) => o.reason && o.vendor + ": " + o.reason),
    ]),
    exceptions = c.exceptions.map(
      (v) =>
        v.vendor +
        ": " +
        (v.exceptions
          .map((x) => x.no + " " + x.title + ": " + x.words)
          .join("; ") || "None"),
    );
  return paper(g, {
    q,
    formatNo: "CLS/PUR/F-05",
    reportKey: "proc-comparison",
    filters: { id: comparison.id },
    docType: c.sent ? comparisonType : undefined,
    docId: c.sent ? comparison.id : undefined,
    data: {
      number: c.reference,
      boxes: [
        [
          {
            title: "DETAILS",
            region: "number",
            rows: [
              ["Number", c.reference],
              ["Date", longDay(comparison.created_at)],
              ["Request", c.rfq.reference],
            ],
          },
          {
            title: "PROJECT",
            region: "shipto",
            rows: [
              ["Project", g.projectId],
              ["Why fewer than three vendors", c.rfq.reason],
            ],
          },
        ],
      ],
      columns: [
        { k: "item", label: "Item", min: 34 },
        { k: "vendor", label: "Vendor", min: 28, weight: 0.8 },
        { k: "rate", label: "Rate ₹", type: "money" },
        { k: "extra", label: "Freight, other ₹", type: "money" },
        { k: "landed", label: "Landed rate ₹", type: "money" },
        { k: "budget", label: "Budget rate ₹", type: "money" },
        { k: "credit", label: "Credit, delivery days", type: "num" },
        { k: "rank", label: "Rank", nowrap: true },
        { k: "chosen", label: "Chosen", type: "num" },
        { k: "amount", label: "Amount ₹", type: "money" },
      ],
      lines,
      sum: "amount",
      sumLabel: "Total without GST ₹",
      after: [
        ...(remarks.some(Boolean)
          ? [
              {
                title: "Budget and reasons",
                text: remarks.filter(Boolean).join("\n"),
              },
            ]
          : []),
        ...(c.termsAsked
          ? [{ title: "Terms exceptions", text: exceptions.join("\n") }]
          : []),
      ],
    },
  });
}
const scopeOf = (deps, actor, d) => ({
  deps,
  actor,
  s: store(deps, actor),
  projectId: d.project_id,
});
export const comparisonResolver = (deps) => ({
  chain: "PROC_ORDER",
  card(d) {
    const g = cardScope(deps, d),
      chosen = chosenOf(g, d.doc_id),
      offers = chosen.map((c) => {
        const l = g.s.find("proc_quote_lines", c.quote_line_id),
          { vendor_id } = g.s.find("proc_quotes", l.quote_id),
          paise = amountOf(c.quantity_milli, l.landed_paise);
        return {
          paise,
          vendor: g.s.find("mdm_catalog", vendor_id).name,
          gst: offerGst(g, vendor_id, l.gst_code, paise),
        };
      }),
      amountPaise = sum(offers, "paise");
    return {
      vendor: [...new Set(offers.map((o) => o.vendor))].join(", "),
      amountPaise,
      // Without a GST code in force there is no total to show.
      totalPaise: offers.some((o) => o.gst === null)
        ? null
        : amountPaise + sum(offers, "gst"),
      ...gateOfLines(chosen),
      lowest: chosen.every((c) => c.rank === 1),
      reason: chosen
        .map((c) => c.reason)
        .filter(Boolean)
        .join(" · "),
      link: cardLink(comparisonsPath, d),
    };
  },
  withdrawReturned: true,
  formatNo: "CLS/PUR/F-05",
  // What the approvers saw on the paper. The words of the budget check are not part of it.
  printed: (d) =>
    store(deps, { companyId: d.company_id, userId: d.submitted_by }).all(
      `SELECT c.rfq_line_id,c.quantity_milli,c.reason,q.vendor_id,l.rate_paise,l.landed_paise,l.gst_code
 FROM proc_comparison_lines c JOIN proc_quote_lines l ON l.id=c.quote_line_id JOIN proc_quotes q ON q.id=l.quote_id
 WHERE c.company_id=? AND c.comparison_id=? AND c.deleted_at IS NULL ORDER BY c.rfq_line_id,c.quote_line_id`,
      d.company_id,
      d.doc_id,
    ),
  canView: (a, id, projectId) =>
    valid(id) &&
    store(deps, a).one(
      "SELECT project_id FROM proc_comparisons WHERE company_id=? AND id=? AND work_choice IS NULL AND deleted_at IS NULL",
      a.companyId,
      id,
    )?.project_id === projectId &&
    isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
    can(a, comparisonView, { projectId }),
  resubmitAmount(actor, d) {
    const g = scopeOf(deps, actor, d);
    settle(g, d.doc_id);
    return g.s.find("proc_comparisons", d.doc_id).amount_paise;
  },
  onDecision(actor, d) {
    const g = scopeOf(deps, actor, d),
      comparison = g.s.find("proc_comparisons", d.doc_id);
    // The words of the last step stay with the statement. They stop nothing.
    if (["SUBMITTED", "APPROVED"].includes(d.status)) keepGate(g, comparison);
    if (comparison.state !== d.status)
      g.s.save("proc_comparisons", { state: d.status }, comparison);
  },
});
