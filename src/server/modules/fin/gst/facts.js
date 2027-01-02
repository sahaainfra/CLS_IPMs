import {
  challanType,
  gstAccounts,
  gstFlag,
  gstView,
  heads,
  monthType,
  moveType,
} from "../../../../shared/gstLedgers.js";
import { voucherType } from "../../../../shared/finBooks.js";
import { monthDays } from "../../../../shared/finCentres.js";
import {
  billType,
  directType,
  holdOptionKey,
  noteType,
} from "../../../../shared/payables.js";
import { can } from "../../../platform/authz/index.js";
import { check, valid } from "../../eng/validators.js";
import { date } from "../../hr/validators.js";
import { partnerTax } from "../../mdm/partnerMaster.js";
import { today } from "../../updates/store.js";
import { finScope } from "../access.js";
import { inStatement, statementRead } from "../apTax.js";
import { optionValue } from "../options.js";
import { byPlace, none, plus } from "./setOff.js";
// What the books say of the GST of one registration. Every figure is read from
// the lines of the journals that carry the GSTIN; only the GST that is no credit
// is read from the bills, because it is a cost there and stands on no GST account.
/** The registrations that a person sees. A registration is seen whole or not at
 * all, so the right is asked for each of its projects. */
export function gstScope(deps, a, right = gstView) {
  const s = finScope(deps, a, right, gstFlag),
    codes = s
      .all(
        "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL",
        s.c,
      )
      .map((p) => p.code),
    registrations = s
      .all(
        "SELECT gstin,state_name,projects FROM fin_gst_settings WHERE company_id=? AND state='ACTIVE' AND deleted_at IS NULL ORDER BY gstin",
        s.c,
      )
      .map((r) => ({
        gstin: r.gstin,
        stateName: r.state_name,
        projects: JSON.parse(r.projects),
      }))
      .filter((r) =>
        (r.projects.length ? r.projects : codes).every((projectId) =>
          can(a, right, { projectId }),
        ),
      );
  check(registrations.length, 403, "Finance access denied");
  return { deps, actor: a, s, registrations };
}
/** The registration that is asked for, or the first one. */
export function chosen(g, gstin) {
  if (!gstin) return g.registrations[0];
  const r = g.registrations.find((x) => x.gstin === gstin);
  check(r, 403, "Finance access denied");
  return r;
}
/** The month of a request, or the one before this month: its GST is due now. */
export function monthOf(deps, asked) {
  const now = today(deps).slice(0, 7);
  if (!asked) {
    const [y, m] = now.split("-").map(Number);
    return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  }
  check(
    valid(asked) && date(asked + "-01") && asked <= now,
    422,
    "Choose the month",
  );
  return asked;
}
export const lastDay = (month) => monthDays(month)[1];
/** The project that a paper of the registration is filed under. */
export const filedUnder = (r) => {
  check(r.projects.length, 409, "The GST registration has no project");
  return r.projects[0];
};
const roles = new Map([
  ...Object.entries(gstAccounts.input).map(([h, code]) => [code, ["input", h]]),
  ...Object.entries(gstAccounts.output).map(([h, code]) => [code, ["output", h]]),
  [gstAccounts.reverseInput, ["reverseInput", null]],
  [gstAccounts.reversePayable, ["reversePayable", null]],
]);
// The journals of this page itself: they settle the tax and are not read as tax.
const ownTypes = JSON.stringify([monthType, moveType, challanType]);
/** The papers with GST of a registration up to a day, each with its lines by
 * month, and what was decided about them. */
export function papersOf(s, { gstin }, to) {
  const papers = new Map();
  for (const r of s.all(
    `SELECT a.code,substr(j.posting_date,1,7) month,j.source_type,j.source_id,j.source_no,min(j.posting_date) day,
       max(l.partner_code) partner_code,max(l.partner_name) partner_name,max(l.reference) reference,max(j.project_id) project_id,
       sum(l.debit_paise-l.credit_paise) paise
     FROM fin_journal_lines l JOIN fin_accounts a ON a.id=l.account_id JOIN fin_journals j ON j.id=l.journal_id
     WHERE l.company_id=?1 AND l.gstin=?2 AND a.code IN (SELECT value FROM json_each(?3)) AND j.posting_date<=?4
       AND j.source_type NOT IN (SELECT value FROM json_each(?5))
     GROUP BY a.code,month,j.source_type,j.source_id ORDER BY day,j.source_no`,
    s.c,
    gstin,
    JSON.stringify([...roles.keys()]),
    to,
    ownTypes,
  )) {
    const key = r.source_type + "|" + r.source_id,
      p = papers.get(key) ?? {
        type: r.source_type,
        id: r.source_id,
        no: r.source_no,
        day: r.day,
        invoiceNo: r.reference ?? r.source_no,
        partnerCode: r.partner_code,
        partnerName: r.partner_name,
        project: r.project_id,
        entries: [],
      },
      [role, head] = roles.get(r.code);
    p.partnerCode ??= r.partner_code;
    p.partnerName ??= r.partner_name;
    p.entries.push({ month: r.month, role, head, paise: r.paise });
    papers.set(key, p);
  }
  return [...papers.values()];
}
const placeOf = (s, gstin, p) => {
  if ([billType, directType].includes(p.type))
    return !!s.find("fin_ap_bills", p.id)?.interstate;
  const theirs =
    p.partnerCode && partnerTax(s, p.partnerCode, p.day)?.gstins[0]?.gstin;
  return !!theirs && theirs.slice(0, 2) !== gstin.slice(0, 2);
};
/** Whether the partner of a paper has a registration. */
export const registered = (s, p) =>
  [billType, directType].includes(p.type)
    ? !!s.find("fin_ap_bills", p.id)?.partner_gstin
    : !!(p.partnerCode && partnerTax(s, p.partnerCode, p.day)?.gstins.length);
/** From which month the credit of each paper counts, and why. A paper without a
 * month is held. */
function claims(s, r, papers) {
  const waits = optionValue(s, holdOptionKey, { gstin: r.gstin }).on,
    moves = Map.groupBy(
      s.all(
        "SELECT source_id,kind,state,month FROM fin_gst_moves WHERE company_id=? AND gstin=? AND kind IN ('STATEMENT','OVERRIDE') AND deleted_at IS NULL ORDER BY month",
        s.c,
        r.gstin,
      ),
      (m) => m.source_id,
    ),
    of = (type, id) => {
      // What a person wrote into the books himself has no invoice to wait for.
      if (type === voucherType) return { from: "", why: "VOUCHER" };
      if (!waits) return { from: "", why: "OPEN" };
      const own = moves.get(id) ?? [],
        counts = own.find((m) => m.state === "APPROVED");
      if (counts) return { from: counts.month, why: counts.kind };
      if (
        statementRead() &&
        [billType, directType].includes(type) &&
        inStatement(s, s.find("fin_ap_bills", id))
      )
        return { from: "", why: "STATEMENT" };
      return {
        from: null,
        why: own.some((m) => ["SUBMITTED", "RETURNED"].includes(m.state))
          ? "ASKED"
          : "NOT_IN_2B",
      };
    };
  return (p) => {
    // A debit note goes the way of its bill.
    const note = p.type === noteType && s.find("fin_ap_debit_notes", p.id);
    if (!note) return of(p.type, p.id);
    const bill = s.find("fin_ap_bills", note.bill_id);
    p.billId = bill.id;
    return of(bill.kind === "DIRECT" ? directType : billType, bill.id);
  };
}
export const empty = () => ({
  output: none(),
  claimed: none(),
  reverse: none(),
  reverseInput: none(),
  reversed: none(),
  reclaimed: none(),
  common: none(),
  tds: none(),
});
export const join = (a, b, sign = 1) =>
  Object.fromEntries(Object.keys(a).map((k) => [k, plus(a[k], b[k], sign)]));
const moveField = {
  REVERSED: "reversed",
  RECLAIMED: "reclaimed",
  COMMON: "common",
  TDS_CREDIT: "tds",
};
export const amounts = (m) => ({
  cgst: m.cgst_paise,
  sgst: m.sgst_paise,
  igst: m.igst_paise,
});
/** The facts of a registration up to the end of a month: the figures of each
 * month, and the papers behind them with the credit of each. */
export function gstFacts(s, r, to) {
  const months = new Map(),
    of = (month) => {
      if (!months.has(month)) months.set(month, empty());
      return months.get(month);
    },
    papers = papersOf(s, r, lastDay(to)),
    claim = claims(s, r, papers),
    add = (month, field, parts) => {
      const f = of(month);
      f[field] = plus(f[field], parts);
    };
  for (const p of papers) {
    const reverse = p.entries.some((e) => !e.head),
      interstate = reverse && placeOf(s, r.gstin, p);
    p.parts = p.entries.map((e) => ({
      month: e.month,
      role: e.role,
      heads: e.head
        ? { ...none(), [e.head]: e.role === "output" ? -e.paise : e.paise }
        : byPlace(e.role === "reversePayable" ? -e.paise : e.paise, interstate),
    }));
    for (const x of p.parts) {
      if (x.role === "output") add(x.month, "output", x.heads);
      if (x.role === "reversePayable") add(x.month, "reverse", x.heads);
      // Tax under reverse charge is its own proof: it counts in its month.
      if (x.role === "reverseInput") add(x.month, "reverseInput", x.heads);
      if (x.role !== "input") continue;
      p.claim ??= claim(p);
      x.claimed =
        p.claim.from === null
          ? null
          : x.month > p.claim.from
            ? x.month
            : p.claim.from;
      if (x.claimed !== null) add(x.claimed, "claimed", x.heads);
    }
  }
  const moves = s.all(
    "SELECT * FROM fin_gst_moves WHERE company_id=? AND gstin=? AND kind IN ('REVERSED','RECLAIMED','COMMON','TDS_CREDIT') AND month<=? AND deleted_at IS NULL ORDER BY moved_on,number",
    s.c,
    r.gstin,
    to,
  );
  for (const m of moves) add(m.month, moveField[m.kind], amounts(m));
  return { months, papers, moves };
}
/** GST of bills that is no credit, by section 17(5), in a month. */
export const blockedLines = (s, { gstin }, month) =>
  s
    .all(
      `SELECT b.id,b.number,b.kind,b.invoice_no,b.partner_name,b.partner_code,b.project_id,b.approved_on,b.expense_head,b.interstate,l.itc_reason,
         l.cgst_paise,l.sgst_paise,l.igst_paise,l.reverse_paise
       FROM fin_ap_bill_lines l JOIN fin_ap_bills b ON b.id=l.bill_id
       WHERE l.company_id=? AND b.our_gstin=? AND b.state='APPROVED' AND b.approved_on BETWEEN ? AND ? AND l.itc_blocked=1
         AND l.cgst_paise+l.sgst_paise+l.igst_paise+l.reverse_paise>0 AND l.deleted_at IS NULL AND b.deleted_at IS NULL ORDER BY b.approved_on,b.number,l.position`,
      s.c,
      gstin,
      ...monthDays(month),
    )
    .map((l) => ({
      ...l,
      heads: plus(amounts(l), byPlace(l.reverse_paise, l.interstate)),
    }));
/** GST in the books without a registration: a project that has none. It is in no
 * working and is shown until it is put right. */
export const withoutRegistration = (s, to) =>
  s.one(
    `SELECT coalesce(sum(l.debit_paise+l.credit_paise),0) n FROM fin_journal_lines l JOIN fin_accounts a ON a.id=l.account_id JOIN fin_journals j ON j.id=l.journal_id
     WHERE l.company_id=? AND l.gstin IS NULL AND a.code IN (SELECT value FROM json_each(?)) AND j.posting_date<=? AND j.source_type NOT IN (SELECT value FROM json_each(?))`,
    s.c,
    JSON.stringify([...roles.keys()]),
    lastDay(to),
    ownTypes,
  ).n;
/** What the accounts of the input stand at, every journal counted. */
export const booksCredit = (s, { gstin }, to) => {
  const out = none(),
    rows = s.all(
      `SELECT a.code,sum(l.debit_paise-l.credit_paise) n FROM fin_journal_lines l JOIN fin_accounts a ON a.id=l.account_id JOIN fin_journals j ON j.id=l.journal_id
       WHERE l.company_id=? AND l.gstin=? AND a.code IN (SELECT value FROM json_each(?)) AND j.posting_date<=? GROUP BY a.code`,
      s.c,
      gstin,
      JSON.stringify([...Object.values(gstAccounts.input), gstAccounts.reverseInput]),
      lastDay(to),
    );
  let reverse = 0;
  for (const r of rows) {
    const head = heads.find((h) => gstAccounts.input[h] === r.code);
    if (head) out[head] = r.n;
    else reverse = r.n;
  }
  return { ...out, reverse };
};
