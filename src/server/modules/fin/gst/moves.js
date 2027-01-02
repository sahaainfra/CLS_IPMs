import {
  commonEvent,
  creditType,
  gstAccounts,
  gstEdit,
  gstFlag,
  gstPath,
  gstView,
  heads,
  movedEvent,
  moveType,
  overrideEvent,
  statementEvent,
  tdsEvent,
  whyWords,
} from "../../../../shared/gstLedgers.js";
import {
  billType,
  directType,
  expenseHeads,
  itcWords,
  noteType,
} from "../../../../shared/payables.js";
import { can } from "../../../platform/authz/index.js";
import { defineEvent, emit, on } from "../../../platform/events/index.js";
import { workflow } from "../../../platform/workflow/service.js";
import { isEnabled } from "../../core/flags.js";
import { ensureSeries, issueNumber } from "../../core/numbering/index.js";
import { check } from "../../eng/validators.js";
import { atomic, instant, offset, store, today } from "../../updates/store.js";
import {
  amounts,
  blockedLines,
  chosen,
  filedUnder,
  gstFacts,
  gstScope,
  lastDay,
  monthOf,
  registered,
} from "./facts.js";
// It defines the event that gives our own invoice its number.
import "../journals.js";
import { ruleOn } from "./rules.js";
import { none, plus, shareOf, total } from "./setOff.js";
import { clientTds } from "./working.js";
// What is decided about a credit: that it is in the GSTR-2B of a month, that it is
// claimed without it, that it goes back because the supplier was not paid in time,
// and that it is claimed again after the payment.
const table = "fin_gst_moves";
const money = ["projectId", "docType", "docId", "docNo", "amountPaise", "postingDate"];
for (const name of [movedEvent, commonEvent, tdsEvent])
  defineEvent(name, { module: "fin", money: true, fields: money });
// For later steps: a credit that was held counts from a month.
defineEvent(statementEvent, { module: "fin", fields: ["projectId", "gstin", "month", "sourceId"] });
defineEvent(overrideEvent, { module: "fin", fields: ["projectId", "gstin", "month", "sourceId"] });
export const isConfirmed = (s, gstin, month) =>
  !!s.one(
    "SELECT 1 FROM fin_gst_months WHERE company_id=? AND gstin=? AND month=? AND deleted_at IS NULL",
    s.c,
    gstin,
    month,
  );
const openMonth = (s, r, month) =>
  check(!isConfirmed(s, r.gstin, month), 409, "The GST of this month is confirmed");
const nextNumber = (deps, a, s, series, right, projectId, at, key) => {
  ensureSeries(deps.db, {
    companyId: s.c,
    series,
    format: "{PREFIX}/{YY}/{SEQ:4}",
    reset: "YEARLY",
    createPermission: right,
  });
  return issueNumber(deps.db, {
    companyId: s.c,
    series,
    projectId,
    actor: a,
    requestKey: key,
    at,
  });
};
export { nextNumber };
/** The last day of a month, or today while it runs. */
export const postingDay = (deps, month) => {
  const last = lastDay(month),
    now = today(deps);
  return last < now ? last : now;
};
function save(deps, a, s, r, m, event) {
  const projectId = filedUnder(r),
    day = postingDay(deps, m.month),
    number = nextNumber(deps, a, s, "GM", gstEdit, projectId, new Date(instant(deps))),
    parts = m.heads,
    id = s.save(table, {
      project_id: projectId,
      number,
      gstin: r.gstin,
      kind: m.kind,
      month: m.month,
      moved_on: day,
      source_type: m.source?.type ?? null,
      source_id: m.source?.id ?? null,
      source_no: m.source?.no ?? null,
      partner_code: m.partner?.code ?? null,
      partner_name: m.partner?.name ?? null,
      cgst_paise: parts.cgst,
      sgst_paise: parts.sgst,
      igst_paise: parts.igst,
      basis: m.basis ? JSON.stringify(m.basis) : null,
      reason: m.reason ?? null,
    });
  emit(deps, a, event, {
    projectId,
    docType: moveType,
    docId: id,
    docNo: number,
    amountPaise: total(parts),
    postingDate: day,
    taxSplit: {},
  });
  return s.find(table, id);
}
// ---------- in GSTR-2B ----------
/** Says that papers stand in the GSTR-2B of a month. Their credit counts from that
 * month, and the GST that a payment kept back is free. The upload of the statement
 * (ERP-174) calls it with its matches. `papers` are [{type,id}]; a paper that is
 * marked already stays as it is. Called in a transaction; it answers how many were new. */
export function markInStatement(deps, a, r, month, papers) {
  const s = store(deps, a),
    projectId = filedUnder(r),
    marked = new Set(
      s
        .all(
          `SELECT source_id FROM ${table} WHERE company_id=? AND kind='STATEMENT' AND source_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL`,
          s.c,
          JSON.stringify(papers.map((p) => p.id)),
        )
        .map((x) => x.source_id),
    );
  let made = 0;
  for (const p of papers) {
    if (marked.has(p.id)) continue;
    marked.add(p.id);
    s.save(table, {
      project_id: projectId,
      gstin: r.gstin,
      kind: "STATEMENT",
      month,
      moved_on: today(deps),
      source_type: p.type,
      source_id: p.id,
      source_no: p.no ?? null,
      partner_code: p.partnerCode ?? null,
      partner_name: p.partnerName ?? null,
    });
    emit(deps, a, statementEvent, { projectId, gstin: r.gstin, month, sourceId: p.id });
    made++;
  }
  return made;
}
/** The held papers of a registration at the end of a month. */
const heldPapers = (s, r, month) =>
  gstFacts(s, r, month).papers.filter((p) => p.claim && p.claim.from === null);
const asked = (b) => {
  check(
    Array.isArray(b?.papers) &&
      b.papers.length > 0 &&
      b.papers.length <= 200 &&
      b.papers.every((x) => typeof x === "string"),
    422,
    "Choose the invoices",
  );
  return new Set(b.papers);
};
/** POST /fin/gst/itc/statement: a person read the statement on the portal. */
export function inStatementByHand(deps, a, b) {
  const g = gstScope(deps, a, gstEdit),
    { s } = g,
    r = chosen(g, b?.gstin),
    month = monthOf(deps, b?.month),
    ids = asked(b);
  return atomic(deps.db, () => {
    openMonth(s, r, month);
    const found = heldPapers(s, r, month).filter((p) => ids.has(p.id));
    check(found.length === ids.size, 409, "An invoice is not held any more");
    return { marked: markInStatement(deps, a, r, month, found) };
  });
}
/** POST /fin/gst/itc/statement/undo: a paper was marked by mistake. Its credit is held
 * again. What counted in a confirmed month stays. */
export function outOfStatement(deps, a, b) {
  const g = gstScope(deps, a, gstEdit),
    { s } = g,
    r = chosen(g, b?.gstin),
    m = s.one(
      `SELECT * FROM ${table} WHERE company_id=? AND gstin=? AND source_id=? AND kind='STATEMENT' AND deleted_at IS NULL`,
      s.c,
      r.gstin,
      String(b?.paper ?? ""),
    );
  check(m, 409, "This invoice is not marked as in GSTR-2B");
  return atomic(deps.db, () => {
    const p = gstFacts(s, r, today(deps).slice(0, 7)).papers.find((x) => x.id === m.source_id),
      counted = (p?.parts ?? []).map((x) => x.claimed).filter(Boolean);
    for (const month of counted) openMonth(s, r, month);
    s.save(table, { deleted_at: instant(deps) }, m);
    return { id: m.id };
  });
}
// ---------- claimed without it ----------
/** POST /fin/gst/itc/override: a credit that is not in GSTR-2B is claimed with a
 * reason. The Accounts Manager and the CFO approve it. */
export function askOverride(deps, a, b, key) {
  const g = gstScope(deps, a, gstEdit),
    { s } = g,
    r = chosen(g, b?.gstin),
    month = monthOf(deps, b?.month),
    reason = String(b?.reason ?? "").trim();
  check(
    reason.length >= 10 && reason.length <= 500,
    422,
    "Give the reason in 10 letters or more",
  );
  return atomic(deps.db, () => {
    openMonth(s, r, month);
    const p = heldPapers(s, r, month).find((x) => x.id === b.paper);
    check(p, 409, "An invoice is not held any more");
    check(p.claim.why !== "ASKED", 409, "An exception waits for approval already");
    const sum = p.parts.reduce((n, x) => (x.role === "input" ? plus(n, x.heads) : n), none()),
      projectId = filedUnder(r),
      number = nextNumber(deps, a, s, "GM", gstEdit, projectId, new Date(instant(deps)), key),
      id = s.save(table, {
        project_id: projectId,
        number,
        gstin: r.gstin,
        kind: "OVERRIDE",
        state: "SUBMITTED",
        month,
        moved_on: today(deps),
        source_type: p.type,
        source_id: p.id,
        source_no: p.invoiceNo,
        partner_code: p.partnerCode,
        partner_name: p.partnerName,
        cgst_paise: Math.max(0, sum.cgst),
        sgst_paise: Math.max(0, sum.sgst),
        igst_paise: Math.max(0, sum.igst),
        reason,
      });
    workflow(deps).submit(
      a,
      { projectId, docType: creditType, docNo: number, docId: id, amount: total(amounts(s.find(table, id))) },
      key + ":send",
    );
    return { id, number };
  });
}
export const creditResolvers = (deps) => ({
  [creditType]: {
    chain: creditType,
    canView(a, id) {
      const m = store(deps, a).find(table, id);
      return (
        !!m &&
        isEnabled(deps.db, gstFlag, deps.config.mode, a.companyId) &&
        can(a, gstView, { projectId: m.project_id })
      );
    },
    beforeAction(a, d, _task, action) {
      const m = store(deps, a).find(table, d.doc_id);
      check(action !== "approve" || m.created_by !== a.userId, 403, "The maker cannot approve");
    },
    resubmitAmount: (a, d) => total(amounts(store(deps, a).find(table, d.doc_id))),
    details(d) {
      const m = store(deps, { companyId: d.company_id }).find(table, d.doc_id);
      return { credit: [m.source_no, m.partner_name, m.gstin, m.month, m.reason].filter(Boolean) };
    },
    card(d) {
      const m = store(deps, { companyId: d.company_id }).find(table, d.doc_id);
      return {
        vendor: m.partner_name,
        note: m.reason,
        link: gstPath + "?" + new URLSearchParams({ q: "itc", id: m.gstin + "." + m.month }),
      };
    },
    onDecision(a, d) {
      const s = store(deps, a),
        m = s.find(table, d.doc_id);
      if (d.status === m.state) return;
      if (d.status !== "APPROVED") return s.save(table, { state: d.status }, m);
      // The month may have been confirmed while the paper waited.
      check(!isConfirmed(s, m.gstin, m.month), 409, "The GST of this month is confirmed");
      s.save(table, { state: "APPROVED" }, m);
      emit(deps, a, overrideEvent, {
        projectId: m.project_id,
        gstin: m.gstin,
        month: m.month,
        sourceId: m.source_id,
      });
    },
  },
});
// ---------- not paid in time ----------
/** What was billed on papers, and what of it was paid by a day, read at once. */
function settledBy(s, ids, day) {
  const list = JSON.stringify(ids),
    sums = (sql, ...v) => new Map(s.all(sql, s.c, list, ...v).map((r) => [r.id, r.n])),
    paid = sums(
      "SELECT l.source_id id,sum(l.settled_paise) n FROM fin_pay_lines l JOIN fin_pay_runs r ON r.id=l.run_id WHERE l.company_id=? AND l.source_id IN (SELECT value FROM json_each(?)) AND l.state='PAID' AND r.released_on<=? AND l.deleted_at IS NULL GROUP BY l.source_id",
      day,
    ),
    notes = sums(
      "SELECT bill_id id,sum(total_paise) n FROM fin_ap_debit_notes WHERE company_id=? AND bill_id IN (SELECT value FROM json_each(?)) AND state='APPROVED' AND deleted_at IS NULL GROUP BY bill_id",
    ),
    out = new Map();
  for (const b of s.all(
    "SELECT id,invoice_date,total_paise,tds_paise FROM fin_ap_bills WHERE company_id=? AND id IN (SELECT value FROM json_each(?))",
    s.c,
    list,
  )) {
    const due = b.total_paise - (notes.get(b.id) ?? 0);
    // The TDS of a bill is paid for the supplier.
    out.set(b.id, { on: b.invoice_date, duePaise: due, paidPaise: Math.min(due, (paid.get(b.id) ?? 0) + b.tds_paise) });
  }
  for (const b of s.all(
    "SELECT id,billed_on,net_paise,paid_paise,paid_on FROM ctr_bills WHERE company_id=? AND id IN (SELECT value FROM json_each(?))",
    s.c,
    list,
  ))
    out.set(b.id, {
      on: b.billed_on,
      duePaise: b.net_paise,
      paidPaise: Math.min(b.net_paise, Math.max(paid.get(b.id) ?? 0, b.paid_on && b.paid_on <= day ? b.paid_paise : 0)),
    });
  return out;
}
/** The credit that goes back, or comes again, at the end of a month: by the part
 * of the bill that is unpaid after the days of the rule. */
export function unpaidCredit(s, r, month, facts = gstFacts(s, r, month)) {
  const day = postingDay(s.deps, month),
    days = ruleOn(s, "UNPAID_DAYS", day);
  if (days === null) return [];
  const moved = Map.groupBy(
      facts.moves.filter((m) => ["REVERSED", "RECLAIMED"].includes(m.kind)),
      (m) => m.source_id,
    ),
    out = [];
  const papers = facts.papers.filter(
      (p) =>
        p.claim &&
        p.claim.from !== null &&
        p.claim.from <= month &&
        [billType, directType, "CTR_SUB_BILL"].includes(p.type),
    ),
    bills = settledBy(s, papers.map((p) => p.id), day),
    // A debit note took its own part of the credit back.
    notes = Map.groupBy(
      facts.papers.filter((p) => p.type === noteType),
      (p) => p.billId,
    );
  for (const p of papers) {
    const b = bills.get(p.id);
    if (!b || b.duePaise <= 0 || (offset(b.on, days) >= day && !moved.has(p.id))) continue;
    const credit = [p, ...(notes.get(p.id) ?? [])]
      .flatMap((x) => x.parts)
      .filter((x) => x.role === "input" && x.month <= month)
      .reduce((n, x) => plus(n, x.heads), none());
    if (total(credit) <= 0 || heads.some((h) => credit[h] < 0)) continue;
    const late = offset(b.on, days) < day,
      goes = late ? shareOf(credit, b.duePaise - b.paidPaise, b.duePaise) : none(),
      gone = (moved.get(p.id) ?? []).reduce(
        (n, m) => plus(n, amounts(m), m.kind === "REVERSED" ? 1 : -1),
        none(),
      ),
      change = plus(goes, gone, -1);
    if (!total(change)) continue;
    const back = total(change) > 0;
    out.push({
      kind: back ? "REVERSED" : "RECLAIMED",
      source: { type: p.type, id: p.id, no: p.invoiceNo },
      partner: { code: p.partnerCode, name: p.partnerName },
      heads: back ? change : plus(none(), change, -1),
      basis: { billedOn: b.on, days, unpaidPaise: b.duePaise - b.paidPaise, billPaise: b.duePaise },
    });
  }
  return out.filter((m) => heads.every((h) => m.heads[h] >= 0));
}
/** POST /fin/gst/itc/unpaid: writes the reversals and the claims of a month. */
export function runUnpaid(deps, a, b) {
  const g = gstScope(deps, a, gstEdit),
    { s } = g,
    r = chosen(g, b?.gstin),
    month = monthOf(deps, b?.month);
  return atomic(deps.db, () => {
    openMonth(s, r, month);
    const list = unpaidCredit(s, r, month);
    check(list.length, 409, "No credit goes back or comes again in this month");
    for (const m of list) save(deps, a, s, r, { ...m, month }, movedEvent);
    return {
      reversed: list.filter((m) => m.kind === "REVERSED").length,
      reclaimed: list.filter((m) => m.kind === "RECLAIMED").length,
    };
  });
}
/** POST /fin/gst/itc/common: the share of exempt supplies in the common credit. */
export function giveBackCommon(deps, a, b) {
  const g = gstScope(deps, a, gstEdit),
    { s } = g,
    r = chosen(g, b?.gstin),
    month = monthOf(deps, b?.month),
    { exemptPaise, turnoverPaise, credit } = b ?? {},
    whole = (n) => Number.isSafeInteger(n) && n >= 0;
  check(
    ruleOn(s, "COMMON_CREDIT", lastDay(month)) === true,
    409,
    "Common credit is switched off: the company has no exempt supply",
  );
  check(
    whole(exemptPaise) && whole(turnoverPaise) && exemptPaise > 0 && exemptPaise <= turnoverPaise,
    422,
    "The exempt supplies are a part of the turnover",
  );
  check(credit && heads.every((h) => whole(credit[h])) && total(credit) > 0, 422, "Enter the common credit");
  return atomic(deps.db, () => {
    openMonth(s, r, month);
    check(
      !s.one(
        `SELECT 1 FROM ${table} WHERE company_id=? AND gstin=? AND month=? AND kind='COMMON' AND deleted_at IS NULL`,
        s.c,
        r.gstin,
        month,
      ),
      409,
      "The common credit of this month is entered already",
    );
    const own = gstFacts(s, r, month).months.get(month),
      claimed = own ? plus(own.claimed, own.reverseInput) : none();
    check(
      heads.every((h) => credit[h] <= Math.max(0, claimed[h])),
      422,
      "The common credit is more than the credit of the month",
    );
    const back = shareOf(credit, exemptPaise, turnoverPaise);
    check(total(back) > 0, 422, "Nothing goes back");
    const m = save(
      deps,
      a,
      s,
      r,
      { kind: "COMMON", month, heads: back, basis: { exemptPaise, turnoverPaise, credit } },
      commonEvent,
    );
    return { id: m.id, number: m.number, totalPaise: total(back) };
  });
}
/** POST /fin/gst/tds-credit: GST that a client cut has reached the cash ledger. */
export function acceptTds(deps, a, b) {
  const g = gstScope(deps, a, gstEdit),
    { s } = g,
    r = chosen(g, b?.gstin),
    month = monthOf(deps, b?.month),
    parts = Object.fromEntries(heads.map((h) => [h, b?.[h] ?? 0]));
  check(
    heads.every((h) => Number.isSafeInteger(parts[h]) && parts[h] >= 0) && total(parts) > 0,
    422,
    "Enter the amount",
  );
  return atomic(deps.db, () => {
    openMonth(s, r, month);
    const c = clientTds(s, r, month).find((x) => x.partnerCode === b.partnerCode);
    check(c, 422, "Choose the client");
    check(total(parts) <= c.waitingPaise, 422, "This is more than the client cut");
    const m = save(
      deps,
      a,
      s,
      r,
      { kind: "TDS_CREDIT", month, heads: parts, partner: { code: c.partnerCode, name: c.partnerName } },
      tdsEvent,
    );
    return { id: m.id, number: m.number };
  });
}
// ---------- the invoice of our own under reverse charge ----------
// A supplier without a registration gives no tax invoice. The company numbers its
// own in the step that brings the tax into the books, one for a paper.
on("fin.journal.posted", (data, actor, deps) => {
  if (data.reversesId) return;
  const s = store(deps, actor),
    line = s.one(
      `SELECT l.gstin,sum(l.credit_paise) tax,j.project_id,j.posting_date FROM fin_journal_lines l JOIN fin_accounts a ON a.id=l.account_id JOIN fin_journals j ON j.id=l.journal_id
       WHERE l.company_id=? AND l.journal_id=? AND a.code=? AND l.credit_paise>0 AND l.gstin IS NOT NULL GROUP BY l.gstin`,
      s.c,
      data.docId,
      gstAccounts.reversePayable,
    );
  if (!line?.project_id) return;
  const party = s.one(
      "SELECT partner_code code,partner_name name FROM fin_journal_lines WHERE company_id=? AND journal_id=? AND partner_name IS NOT NULL ORDER BY line_no LIMIT 1",
      s.c,
      data.docId,
    ),
    p = { type: data.sourceType, id: data.sourceId, partnerCode: party?.code, day: line.posting_date };
  if (
    !party ||
    registered(s, p) ||
    s.one(
      "SELECT 1 FROM fin_gst_self_invoices WHERE company_id=? AND source_id=? AND deleted_at IS NULL",
      s.c,
      data.sourceId,
    )
  )
    return;
  ensureSeries(deps.db, {
    companyId: s.c,
    series: "RCI",
    format: "{PREFIX}/{YY}/{SEQ:4}",
    reset: "YEARLY",
    createPermission: gstEdit,
  });
  s.save("fin_gst_self_invoices", {
    project_id: line.project_id,
    number: issueNumber(deps.db, {
      companyId: s.c,
      series: "RCI",
      at: new Date(line.posting_date + "T06:30:00Z"),
    }),
    gstin: line.gstin,
    invoice_on: line.posting_date,
    source_type: data.sourceType,
    source_id: data.sourceId,
    source_no: s.find("fin_journals", data.docId).source_no,
    partner_code: party.code,
    partner_name: party.name,
    tax_paise: line.tax,
  });
});
// ---------- the lists ----------
const size = 50;
/** GET /fin/gst/itc: every credit of a month with its word, and what is held. */
export function itcLines(deps, a, q = {}) {
  const g = gstScope(deps, a),
    { s } = g,
    r = chosen(g, q.gstin),
    month = monthOf(deps, q.month),
    facts = gstFacts(s, r, month),
    rows = [];
  for (const p of facts.papers) {
    const row = (word, why, list) => {
      const sum = list.reduce((n, x) => plus(n, x.heads), none());
      if (total(sum))
        rows.push({
          word,
          why: whyWords[why],
          id: p.id,
          type: p.type,
          no: p.no,
          invoiceNo: p.invoiceNo,
          partner: p.partnerName,
          day: p.day,
          project: p.project,
          marked: why === "STATEMENT",
          ...sum,
          totalPaise: total(sum),
        });
    };
    const input = p.parts.filter((x) => x.role === "input");
    row("ELIGIBLE", p.claim?.why, input.filter((x) => x.claimed === month));
    row("ELIGIBLE", "REVERSE", p.parts.filter((x) => x.role === "reverseInput" && x.month === month));
    row("HELD", p.claim?.why === "ASKED" ? "ASKED" : "NOT_IN_2B", input.filter((x) => x.claimed === null || x.claimed > month));
  }
  for (const l of blockedLines(s, r, month))
    rows.push({
      word: "BLOCKED",
      // The reason of a head is its name. What a person wrote stays as it was written.
      ...(l.expense_head && l.itc_reason?.endsWith(expenseHeads[l.expense_head].label)
        ? { why: itcWords.BLOCKED, head: expenseHeads[l.expense_head].label }
        : { why: l.itc_reason }),
      id: l.id,
      type: l.kind === "DIRECT" ? directType : billType,
      no: l.number,
      invoiceNo: l.invoice_no,
      partner: l.partner_name,
      day: l.approved_on,
      project: l.project_id,
      ...l.heads,
      totalPaise: total(l.heads),
    });
  for (const m of facts.moves.filter((x) => x.month === month && x.kind !== "TDS_CREDIT"))
    rows.push({
      word: m.kind,
      why: null,
      id: m.source_id ?? m.id,
      type: m.source_type,
      no: m.number,
      invoiceNo: m.source_no ?? m.number,
      partner: m.partner_name,
      day: m.moved_on,
      project: m.project_id,
      ...amounts(m),
      totalPaise: total(amounts(m)),
    });
  const words = {};
  for (const x of rows) {
    words[x.word] ??= { count: 0, totalPaise: 0 };
    words[x.word].count++;
    words[x.word].totalPaise += x.totalPaise;
  }
  const text = String(q.search ?? "").trim().toLowerCase(),
    found = rows.filter(
      (x) =>
        (!q.word || x.word === q.word) &&
        (!text ||
          [x.no, x.invoiceNo, x.partner].some((v) => v?.toLowerCase().includes(text))),
    ),
    pages = Math.max(1, Math.ceil(found.length / size)),
    page = Math.min(pages, Math.max(1, Number.parseInt(q.page, 10) || 1)),
    confirmed = isConfirmed(s, r.gstin, month),
    edit =
      !confirmed &&
      (r.projects.length ? r.projects : [undefined]).every((projectId) => can(a, gstEdit, { projectId })),
    due = confirmed ? [] : unpaidCredit(s, r, month, facts);
  return {
    gstin: r.gstin,
    stateName: r.stateName,
    registrations: g.registrations.map(({ gstin, stateName }) => ({ gstin, stateName })),
    month,
    confirmed,
    words,
    rows: found.slice((page - 1) * size, page * size),
    count: found.length,
    page,
    pages,
    unpaid: {
      reversed: due.filter((m) => m.kind === "REVERSED").length,
      reclaimed: due.filter((m) => m.kind === "RECLAIMED").length,
      totalPaise: due.reduce((n, m) => n + (m.kind === "REVERSED" ? 1 : -1) * total(m.heads), 0),
      days: ruleOn(s, "UNPAID_DAYS", lastDay(month)),
    },
    asked: s
      .all(
        `SELECT id,number,source_id,source_no,partner_name,state,month,reason,cgst_paise,sgst_paise,igst_paise FROM ${table} WHERE company_id=? AND gstin=? AND kind='OVERRIDE' AND state IN ('SUBMITTED','RETURNED') AND deleted_at IS NULL ORDER BY number`,
        s.c,
        r.gstin,
      )
      .map((m) => ({
        id: m.id,
        number: m.number,
        sourceId: m.source_id,
        invoiceNo: m.source_no,
        partner: m.partner_name,
        state: m.state,
        month: m.month,
        reason: m.reason,
        totalPaise: total(amounts(m)),
      })),
    can: {
      edit,
      common: edit && ruleOn(s, "COMMON_CREDIT", lastDay(month)) === true && !words.COMMON,
    },
  };
}
/** GET /fin/gst/reverse: the tax that the company pays for its suppliers. */
export function reverseCharge(deps, a, q = {}) {
  const g = gstScope(deps, a),
    { s } = g,
    r = chosen(g, q.gstin),
    month = monthOf(deps, q.month),
    own = new Map(
      s
        .all(
          "SELECT source_id,number FROM fin_gst_self_invoices WHERE company_id=? AND gstin=? AND deleted_at IS NULL",
          s.c,
          r.gstin,
        )
        .map((x) => [x.source_id, x.number]),
    ),
    of = (p, role) =>
      p.parts
        .filter((x) => x.role === role && x.month === month)
        .reduce((n, x) => plus(n, x.heads), none()),
    rows = gstFacts(s, r, month)
      .papers.map((p) => {
        const tax = of(p, "reversePayable"),
          input = of(p, "reverseInput"),
          bill = [billType, directType].includes(p.type) ? s.find("fin_ap_bills", p.id) : null;
        return {
          id: p.id,
          no: p.no,
          invoiceNo: p.invoiceNo,
          partner: p.partnerName,
          day: p.day,
          registered: registered(s, p),
          head: bill?.expense_head ? expenseHeads[bill.expense_head].label : null,
          taxablePaise: bill?.taxable_paise ?? null,
          ...tax,
          totalPaise: total(tax),
          inputPaise: total(input),
          selfInvoice: own.get(p.id) ?? null,
        };
      })
      .filter((x) => x.totalPaise || x.inputPaise),
    list = ruleOn(s, "RCM_HEADS", lastDay(month));
  return {
    gstin: r.gstin,
    stateName: r.stateName,
    registrations: g.registrations.map(({ gstin, stateName }) => ({ gstin, stateName })),
    month,
    heads: list && list.map((h) => expenseHeads[h].label),
    rows,
    totals: {
      taxPaise: rows.reduce((n, x) => n + x.totalPaise, 0),
      inputPaise: rows.reduce((n, x) => n + x.inputPaise, 0),
    },
    // A head under reverse charge where the supplier charged the GST himself.
    charged: list?.length
      ? s
          .all(
            "SELECT number,invoice_no,partner_name,expense_head,cgst_paise+sgst_paise+igst_paise tax FROM fin_ap_bills WHERE company_id=? AND our_gstin=? AND state='APPROVED' AND reverse_charge=0 AND cgst_paise+sgst_paise+igst_paise>0 AND substr(approved_on,1,7)=? AND expense_head IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ORDER BY number",
            s.c,
            r.gstin,
            month,
            JSON.stringify(list),
          )
          .map((b) => ({
            no: b.number,
            invoiceNo: b.invoice_no,
            partner: b.partner_name,
            head: expenseHeads[b.expense_head].label,
            taxPaise: b.tax,
          }))
      : [],
  };
}
