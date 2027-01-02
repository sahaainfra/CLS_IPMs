// Receivables (ERP-168): where the money of the clients stands. Work done and not billed,
// billed and not certified, certified and not received, paid short, and what the clients
// hold. Client billing (Step 22) owns every figure; this file only puts them together.
import { kindOf, partyTo } from "../../../shared/finParties.js";
import { agedFrom, arBands, arCreate, arFlag, arView, bandOf, dsoDays, noAdvice, quarterOf } from "../../../shared/receivables.js";
import { dueOf, shortKinds } from "../../../shared/billCert.js";
import { receiptRecord } from "../../../shared/bill.js";
import { interestFor, sum } from "../bill/calc.js";
import { unbilledWork } from "../bill/billingComparison.js";
import { billingFigures } from "../bill/figures.js";
import { daysAfter } from "../bill/followups.js";
import { openBills } from "../bill/receipts.js";
import { taxesTaken } from "../bill/receiptPages.js";
import { billProjects, billScope, may } from "../bill/service.js";
import { invoiceOf } from "../bill/taxInvoices.js";
import { isShort, rulesIfApproved, shortReasons } from "../bill/tracker.js";
import { check } from "../eng/validators.js";
import { offset } from "../updates/store.js";
import { optionValue } from "./options.js";
import { partnerOf } from "./posting/parts.js";
const year = 365;
// One scope for each project that the person may read, with its client and its terms.
export function arScopes(deps, actor, asked, right = arView) {
  return billProjects(deps, actor, asked, right, arFlag).map((p) => {
    const g = billScope(deps, actor, p.code, right, arFlag),
      rules = rulesIfApproved(g),
      code = rules?.terms.client ?? null,
      client = code ? (partnerOf(g.s, code) ?? { code, name: code }) : { code: null, name: "" };
    return { ...g, rules, client: { code: client.code ?? code, name: client.name } };
  });
}
// The certified bills that are not paid in full, with their days and what the client said.
function openOf(g) {
  const open = openBills(g);
  if (!open.length) return [];
  const ids = JSON.stringify(open.map((b) => b.id)),
    by = (rows) => new Map(rows.map((r) => [r.bill_id ?? r.id, r])),
    bills = by(g.s.all("SELECT * FROM bill_bills WHERE company_id=? AND id IN (SELECT value FROM json_each(?))", g.s.c, ids)),
    owners = by(g.s.all("SELECT f.bill_id,u.name FROM bill_followups f JOIN iam_users u ON u.id=f.owner_id WHERE f.company_id=? AND f.step='PAID' AND f.bill_id IN (SELECT value FROM json_each(?)) AND f.deleted_at IS NULL", g.s.c, ids)),
    letters = by(g.s.all("SELECT * FROM bill_reminders WHERE company_id=? AND bill_id IN (SELECT value FROM json_each(?)) AND state<>'DROPPED' AND deleted_at IS NULL ORDER BY created_at,rowid", g.s.c, ids)),
    receipts = Map.groupBy(
      g.s.all(
        "SELECT a.bill_id,r.received_on,r.amount_paise,r.bank_ref,r.advice_file_id FROM bill_receipt_allocations a JOIN bill_receipts r ON r.id=a.receipt_id WHERE a.company_id=? AND a.bill_id IN (SELECT value FROM json_each(?)) AND r.state IN ('SUBMITTED','APPROVED') AND a.deleted_at IS NULL AND r.deleted_at IS NULL ORDER BY r.received_on,r.rowid",
        g.s.c,
        ids,
      ),
      (r) => r.bill_id,
    ),
    reasons = shortReasons(g, open.map((b) => b.id)),
    manager = g.s.role("BILLMGR", g.projectId)?.name ?? null;
  return open.map((b) => {
    const bill = bills.get(b.id),
      invoice = invoiceOf(g, bill),
      came = receipts.get(b.id) ?? [],
      letter = letters.get(b.id);
    return {
      id: b.id,
      reference: b.reference,
      projectId: g.projectId,
      projectName: g.projects[0].name,
      client: g.client,
      netPaise: b.netPaise,
      receivedPaise: b.receivedPaise,
      advicePaise: b.advicePaise,
      openPaise: b.openPaise,
      submittedOn: bill.submitted_on,
      certifiedOn: b.certifiedOn,
      dueOn: b.dueOn,
      short: isShort(b),
      invoice: invoice?.state === "APPROVED" ? invoice.reference : null,
      receipts: came.map((r) => ({ on: r.received_on, bankRef: r.bank_ref, amountPaise: r.amount_paise })),
      advice: came.some((r) => r.advice_file_id),
      reason: reasons.get(b.id) ?? null,
      owner: owners.get(b.id)?.name ?? manager,
      followUp: letter ? { id: letter.id, reference: letter.reference, state: letter.state, on: letter.sent_on ?? letter.written_on } : null,
      ...dueOf({ dueOn: b.dueOn }, g.day),
    };
  });
}
const item = (x, more) => ({ id: x.id, reference: x.reference, projectId: x.projectId, client: x.client.name, amountPaise: x.openPaise, dueOn: x.dueOn, word: x.word, days: x.days, ...more }),
  step = (key, rows) => ({ key, count: rows.length, amountPaise: sum(rows), rows });
// GET /fin/receivables/pipeline?scope=
export function pipeline(deps, actor, q = {}) {
  const scopes = arScopes(deps, actor, q.scope ?? q.projectId),
    parts = scopes.map((g) => {
      const f = billingFigures(g),
        work = unbilledWork(g),
        open = openOf(g),
        drafts = g.s.all("SELECT reference,gross_paise FROM bill_bills WHERE company_id=? AND project_id=? AND state IN ('DRAFT','IN_APPROVAL','APPROVED') AND gross_paise>0 AND deleted_at IS NULL ORDER BY reference", g.s.c, g.projectId),
        place = { projectId: g.projectId, client: g.client.name },
        taken = g.s.one(
          `SELECT coalesce(sum(json_extract(d.value,'$.amountPaise')),0) n FROM bill_receipts r, json_each(r.advice_deductions_json) d WHERE r.company_id=? AND r.project_id=? AND r.state='APPROVED' AND r.deleted_at IS NULL AND coalesce(json_extract(d.value,'$.code'),'OTHER')='OTHER'`,
          g.s.c,
          g.projectId,
        ).n;
      return {
        g,
        open,
        UNBILLED: work.amountPaise
          ? [{ id: "work-" + g.projectId, reference: g.projects[0].name, ...place, amountPaise: work.amountPaise, dueOn: null, word: "NOT_DUE", days: 0, since: work.oldestOn, drafts: drafts.map((d) => ({ reference: d.reference, amountPaise: d.gross_paise })) }]
          : [],
        UNCERTIFIED: f.waiting.bills.map((b) => ({ id: b.id, reference: b.reference, ...place, amountPaise: b.grossPaise, dueOn: b.dueOn, ...dueOf({ dueOn: b.dueOn }, g.day) })),
        CERTIFIED: open.map((b) => item(b, { invoice: b.invoice, short: b.short })),
        SHORT: open.filter((b) => b.short).map((b) => item(b)),
        held: { RETENTION: f.retentionPaise, SECURITY: f.securityPaise, WITHHELD: f.withheldPaise, ADVICE: taken },
      };
    }),
    all = (key) => parts.flatMap((p) => p[key]).sort((a, b) => (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999") || a.reference.localeCompare(b.reference)),
    total = (key) => parts.reduce((n, p) => n + p.held[key], 0);
  return {
    today: scopes[0].day,
    steps: ["UNBILLED", "UNCERTIFIED", "CERTIFIED", "SHORT"].map((k) => step(k, all(k))),
    // Certified and without a tax invoice: only where the company invoices on the payment.
    withoutInvoicePaise: sum(parts.flatMap((p) => (p.g.rules?.opt("invoice_on") === "PAYMENT" ? p.open.filter((b) => !b.invoice) : [])), "openPaise"),
    held: Object.fromEntries(["RETENTION", "SECURITY", "WITHHELD", "ADVICE"].map((k) => [k, total(k)])),
    projects: parts.map((p) => ({
      projectId: p.g.projectId,
      projectName: p.g.projects[0].name,
      client: p.g.client,
      ...Object.fromEntries(["UNBILLED", "UNCERTIFIED", "CERTIFIED", "SHORT"].map((k) => [k, sum(p[k])])),
      held: Object.values(p.held).reduce((n, v) => n + v, 0),
    })),
    can: { receive: scopes.some((g) => may(g, arCreate) && may(g, receiptRecord)) },
  };
}
const average = (days) => (days.length ? Math.round(days.reduce((n, d) => n + d, 0) / days.length) : null);
// How late a client is: its certifications and its payments of the last year, early ones as
// zero days. A payment that did not come yet counts with the days until today.
function delays(g) {
  const rows = g.s.all(
      `SELECT b.certification_due_on,b.certified_on,b.payment_due_on,b.paid_on,b.client_state FROM bill_bills b WHERE b.company_id=? AND b.project_id=? AND b.state='CERTIFIED' AND b.certified_on>? AND b.deleted_at IS NULL`,
      g.s.c,
      g.projectId,
      offset(g.day, -year),
    ),
    late = (day, due) => Math.max(0, daysAfter(day, due));
  return {
    certification: rows.filter((r) => r.certification_due_on).map((r) => late(r.certified_on, r.certification_due_on)),
    payment: rows.filter((r) => r.payment_due_on && (r.client_state === "PAID" ? r.paid_on : r.payment_due_on < g.day)).map((r) => late(r.client_state === "PAID" ? r.paid_on : g.day, r.payment_due_on)),
  };
}
const certifiedSince = (g, from) =>
  g.s.one("SELECT coalesce(sum(certified_net_paise),0) n FROM bill_bills WHERE company_id=? AND project_id=? AND state='CERTIFIED' AND certified_on>? AND deleted_at IS NULL", g.s.c, g.projectId, from).n;
// GET /fin/ar/ageing?by=due|certification|submission
export function ageing(deps, actor, q = {}) {
  const by = q.by || "due";
  check(Object.hasOwn(agedFrom, by), 422, "Choose the day to count from");
  const scopes = arScopes(deps, actor, q.scope ?? q.projectId),
    clients = Map.groupBy(scopes.filter((g) => g.client.code), (g) => g.client.code),
    from = { due: "dueOn", certification: "certifiedOn", submission: "submittedOn" }[by],
    keys = ["notDue", ...arBands.map(([k]) => k)];
  const rows = [...clients.values()].map((group) => {
    const bills = group.flatMap(openOf).map((b) => {
        const days = b[from] ? daysAfter(group[0].day, b[from]) : -1;
        return { id: b.id, reference: b.reference, projectId: b.projectId, openPaise: b.openPaise, from: b[from], ageDays: days, band: bandOf(days), short: b.short, dueOn: b.dueOn, word: b.word, days: b.days };
      }),
      base = group.reduce((n, g) => n + certifiedSince(g, offset(g.day, -dsoDays)), 0),
      late = group.map(delays),
      openPaise = sum(bills, "openPaise");
    return {
      client: group[0].client,
      link: partyTo(kindOf("Customer"), group[0].client.code),
      projects: group.map((g) => g.projectId),
      bands: Object.fromEntries(keys.map((k) => [k, sum(bills.filter((b) => b.band === k), "openPaise")])),
      openPaise,
      bills,
      dso: base ? Math.round((openPaise * dsoDays) / base) : null,
      certificationDelay: average(late.flatMap((x) => x.certification)),
      paymentDelay: average(late.flatMap((x) => x.payment)),
    };
  });
  return {
    today: scopes[0].day,
    by,
    dsoDays,
    rows,
    total: { ...Object.fromEntries(keys.map((k) => [k, rows.reduce((n, r) => n + r.bands[k], 0)])), openPaise: sum(rows, "openPaise") },
    interest: interestClaims(scopes),
  };
}
// Interest by the contract on what is paid late: a claim that is shown. It is posted by
// nobody, because it is income only when the client accepts it. Off at first.
export function interestClaims(scopes) {
  const on = scopes.filter((g) => optionValue(g.s, "fin.opt.interest_on_client_delay", { projectId: g.projectId })?.on === true);
  return {
    on: on.length > 0,
    withoutRate: on.filter((g) => !g.rules?.terms.lateInterestBp).map((g) => g.projects[0].name),
    rows: on.flatMap((g) => {
      const bp = g.rules?.terms.lateInterestBp;
      return !bp
        ? []
        : openBills(g)
            .filter((b) => b.dueOn < g.day)
            .map((b) => ({ id: b.id, reference: b.reference, client: g.client.name, openPaise: b.openPaise, days: daysAfter(g.day, b.dueOn), bp, interestPaise: interestFor(b.openPaise, bp, daysAfter(g.day, b.dueOn)) }));
    }),
  };
}
// The word of a short payment: the client's reason, or that no advice came with the money.
export const shortWord = (b) => (b.reason ? shortKinds[b.reason.kind] : b.advice ? "Reason not given" : noAdvice);
// GET /fin/ar/short-payments
export function shortList(deps, actor, q = {}) {
  const scopes = arScopes(deps, actor, q.scope ?? q.projectId),
    rows = scopes
      .flatMap(openOf)
      .filter((b) => b.short)
      .map((b) => ({ ...b, why: shortWord(b) }))
      .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.reference.localeCompare(b.reference));
  return {
    today: scopes[0].day,
    rows,
    totalPaise: sum(rows, "openPaise"),
    // The letter to the client is the one of Client billing (ERP-138).
    can: { ask: scopes.some((g) => may(g, receiptRecord) || may(g, "bill.client_bill.check") || may(g, "bill.certification.accept")) },
  };
}
// GET /fin/ar/taxes: what the clients cut for income tax and GST in the financial year, by
// the quarter. The match with Form 26AS and GSTR-7 comes with the tax returns (ERP-174, 175).
export function clientTaxes(deps, actor, q = {}) {
  const scopes = arScopes(deps, actor, q.scope ?? q.projectId),
    [y, m] = scopes[0].day.split("-").map(Number),
    from = `${m > 3 ? y : y - 1}-04-01`,
    rows = scopes.flatMap((g) =>
      taxesTaken(g, { from, to: g.day })
        .filter((t) => t.kind !== "CESS")
        .map((t, n) => ({ id: g.projectId + n, client: g.client.name, projectId: g.projectId, quarter: quarterOf(t.on), ...t })),
    );
  return {
    today: scopes[0].day,
    from,
    rows: rows.sort((a, b) => b.on.localeCompare(a.on) || a.no.localeCompare(b.no) || a.kind.localeCompare(b.kind)),
    totals: { TDS: sum(rows.filter((r) => r.kind === "TDS")), GST_TDS: sum(rows.filter((r) => r.kind === "GST_TDS")) },
  };
}
