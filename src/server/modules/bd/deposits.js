import { can } from "../../platform/authz/index.js";
import { emit } from "../../platform/events/index.js";
import { submissionFlag as flag } from "../../../shared/bd.js";
import {
  ageBuckets,
  depositChips,
  depositEnter,
  depositView as view,
  settlements,
  warnDays,
} from "../../../shared/tenderMoney.js";
import { check } from "../eng/validators.js";
import { atomic, offset, today } from "../updates/store.js";
import { bdScope, seesTender, tenderFilter } from "./access.js";
import { choice, clientName, day, note } from "./fields.js";
import { heldSql, maskNumber, paperOfTender } from "./papers.js";
import { pages, paper } from "./tenderRead.js";
// The register of the earnest money and the tender fees: what is asked, what is out, what
// has to come back and how long we wait for it. Accounts sees the deposits of every tender.
const all = "bd.emd.view_all";
const open = "d.state IN ('DRAFT','SUBMITTED','RETURNED')",
  chips = (day) => ({
    all: "1=1",
    emd: "d.kind='EMD'",
    fee: "d.kind='FEE'",
    waiting: `(${open} OR (d.state='APPROVED' AND d.issued_on IS NULL AND d.form<>'EXEMPT'))`,
    issued: "d.issued_on IS NOT NULL",
    refund: `${heldSql} AND d.refund_due_on<='${day}'`,
    expiring: `${heldSql} AND d.valid_to<='${offset(day, warnDays)}'`,
  });
const from = `FROM tdr_emd d JOIN tdr_tenders t ON t.id=d.tender_id AND t.deleted_at IS NULL LEFT JOIN mdm_catalog p ON p.id=t.client_id
  WHERE d.company_id=? AND d.deleted_at IS NULL`;
const booked = `(SELECT CASE WHEN q.state IN ('FAILED','WAITING') THEN q.state WHEN q.journal_id IS NULL THEN 'MEMO' ELSE 'POSTED' END FROM core_posting_queue q
  WHERE q.company_id=d.company_id AND q.doc_type='TDR_EMD' AND q.doc_id=d.id AND q.deleted_at IS NULL ORDER BY q.created_at DESC,q.rowid DESC LIMIT 1)`;
const daysBetween = (one, two) => Math.round((Date.parse(two) - Date.parse(one)) / 86400000);
const bucketOf = (days) => ageBuckets.find(([, , to]) => to === null || days <= to)[0];
const isHeld = (d) => d.kind === "EMD" && d.state === "APPROVED" && !!d.issued_on && (d.outcome ?? "HELD") === "HELD";
// What became of the money, in the one word that the register shows.
function refundOf(d, day) {
  if (d.kind !== "EMD" || !d.issued_on) return null;
  if (!isHeld(d)) return d.outcome;
  return d.refund_due_on && d.refund_due_on <= day ? "REFUND_DUE" : "HELD";
}
const row = (a, d, day) => {
  const refund = refundOf(d, day),
    waits = refund === "REFUND_DUE" ? daysBetween(d.refund_due_on, day) : null;
  return {
    id: d.id,
    reference: d.reference,
    tenderId: d.tender_id,
    tender: d.tender,
    name: d.name_of_work,
    client: d.partner ?? d.client_name,
    kind: d.kind,
    form: d.form,
    amountPaise: d.amount_paise,
    instrumentNo: maskNumber(a, d.instrument_no),
    bank: d.bank,
    issuedOn: d.issued_on,
    neededOn: d.needed_on,
    validTo: d.valid_to,
    daysLeft: d.valid_to && isHeld(d) ? daysBetween(day, d.valid_to) : null,
    state: d.state,
    refund,
    refundDueOn: d.refund_due_on,
    bucket: waits === null ? null : bucketOf(waits),
    waitingDays: waits,
    booked: d.booked,
  };
};
const columns = `d.*,t.reference AS tender,t.name_of_work,t.client_name,p.name AS partner,${booked} AS booked`;
export function depositList(deps, a, q = {}) {
  const s = bdScope(deps, a, view, flag),
    { page, size } = pages(q),
    mine = tenderFilter(a, all),
    now = today(deps),
    sql = chips(now),
    chip = q.chip || "all",
    term = String(q.q ?? "").trim().toLowerCase();
  check(Object.hasOwn(depositChips, chip), 422, "Choose a list");
  check(term.length <= 100, 422, "Shorten the search");
  const find = term ? " AND instr(lower(d.reference||' '||t.reference||' '||t.name_of_work||' '||coalesce(t.client_name,p.name,'')||' '||coalesce(d.bank,'')),?)>0" : "",
    source = `${from} AND ${mine.sql}${find}`,
    args = [s.c, ...mine.args, ...(term ? [term] : [])],
    counts = s.one(
      `SELECT ${Object.entries(sql)
        .map(([k, where]) => `count(*) FILTER(WHERE ${where}) AS "${k}"`)
        .join()} ${source}`,
      ...args,
    );
  return {
    today: now,
    counts,
    rows: s
      .all(`SELECT ${columns} ${source} AND ${sql[chip]} ORDER BY d.created_at DESC,d.reference DESC LIMIT ? OFFSET ?`, ...args, size, (page - 1) * size)
      .map((d) => row(a, d, now)),
    page: { page, size, total: counts[chip] },
  };
}
/** The money that clients hold, and how long the part that is due back is late. */
export function depositAgeing(deps, a) {
  const s = bdScope(deps, a, view, flag),
    mine = tenderFilter(a, all),
    now = today(deps),
    held = s.all(`SELECT d.amount_paise AS paise,d.form,d.tender_id AS tender,d.refund_due_on AS due ${from} AND ${mine.sql} AND ${heldSql}`, s.c, ...mine.args),
    due = held.filter((d) => d.due && d.due <= now),
    sum = (list) => list.reduce((n, d) => n + d.paise, 0);
  return {
    today: now,
    heldPaise: sum(held),
    // A guarantee moves no money: the client holds our paper.
    guaranteePaise: sum(held.filter((d) => d.form === "BANK_GUARANTEE")),
    tenders: new Set(held.map((d) => d.tender)).size,
    duePaise: sum(due),
    buckets: ageBuckets.map(([key]) => {
      const list = due.filter((d) => bucketOf(daysBetween(d.due, now)) === key);
      return { key, count: list.length, paise: sum(list) };
    }),
  };
}
const mayAttach = (a, d) => can(a, depositEnter) && d.state === "APPROVED" && d.form !== "EXEMPT";
export function depositRecord(deps, a, id) {
  const { s, row: d, tender: t } = paperOfTender(deps, a, { table: "tdr_emd", right: view, flag, words: "Payment not found", all }, id),
    now = today(deps),
    full = s.one(`SELECT ${columns} ${from} AND d.id=?`, s.c, d.id),
    enter = can(a, depositEnter);
  return {
    ...row(a, full, now),
    ...paper(deps, a, "TDR_EMD", d),
    today: now,
    filedUnder: t.filed_under,
    payee: d.payee ?? clientName(s, t),
    outcomeOn: d.outcome_on,
    outcomeNote: d.outcome_note,
    // The record of the tender opens for the people of the tender only.
    opensTender: can(a, "bd.tender.view") && seesTender(s, a, t.id),
    submissionAt: t.submission_at,
    canSend: d.state === "DRAFT" && d.created_by === a.userId && can(a, "bd.emd.create"),
    canIssue: enter && d.state === "APPROVED" && !d.issued_on && d.form !== "EXEMPT",
    canSettle: enter && isHeld(d),
    canAttach: mayAttach(a, d),
    settlements: isHeld(d) ? Object.keys(settlements).filter((k) => settles(k, d, t)) : [],
  };
}
// Earnest money turns into the security deposit only of a work that we won, and a
// guarantee is given back or called, it turns into nothing else.
const settles = (k, d, t) =>
  k === "REFUND_DUE" ? !d.refund_due_on : k !== "TO_SECURITY" || (t.stage === "WON" && d.form !== "BANK_GUARANTEE");
const posts = { REFUNDED: "emd_refunded", FORFEITED: "emd_forfeited", TO_SECURITY: "emd_to_security" };
/** Accounts enters what became of the earnest money. It goes to the books once. */
export function settleDeposit(deps, a, id, b) {
  const { s, row: d, tender: t } = paperOfTender(deps, a, { table: "tdr_emd", right: depositEnter, flag, words: "Payment not found", all }, id),
    what = choice(settlements, b?.outcome, "Choose what became of the money"),
    on = day(b.on),
    words = note(b.note, "Check the note", 300);
  check(d.kind === "EMD", 409, "A tender fee does not come back");
  check(isHeld(d), 409, d.issued_on ? "This is entered already" : "The payment is not made yet");
  check(settles(what, d, t), 409, what === "REFUND_DUE" ? "This is entered already" : "Earnest money is kept as security only for a work that we won");
  check(on >= d.issued_on && (what === "REFUND_DUE" || on <= today(deps)), 422, "Check the date");
  check(what !== "FORFEITED" || words, 422, "Say why the client keeps the money");
  return atomic(deps.db, () => {
    s.save("tdr_emd", what === "REFUND_DUE" ? { refund_due_on: on } : { outcome: what, outcome_on: on, outcome_note: words }, d);
    if (what !== "REFUND_DUE")
      emit(deps, a, "bd.post." + (what === "REFUNDED" && d.form === "BANK_GUARANTEE" ? "bg_released" : posts[what]), {
        docType: "TDR_EMD",
        docId: d.id,
        docNo: d.reference,
        projectId: t.filed_under,
        tenderId: t.id,
        party: d.payee,
        costCode: "SOH-TDR",
        amountPaise: d.amount_paise,
        postingDate: on,
      });
    return { id: d.id, reference: d.reference, outcome: what };
  });
}
/** What is due back from a tender that ended, called inside the save that ends it. */
export function refundsDue(s, tenderId) {
  for (const held of s.all("SELECT * FROM tdr_emd WHERE company_id=? AND tender_id=? AND kind='EMD' AND outcome='HELD' AND refund_due_on IS NULL AND deleted_at IS NULL", s.c, tenderId))
    s.save("tdr_emd", { refund_due_on: today(s.deps) }, held);
}
// The photo of the guarantee or the draft, for the people who see the deposit.
export const fileResolvers = (deps) => ({
  tdr_emd: (a, id) => {
    let g;
    try {
      g = paperOfTender(deps, a, { table: "tdr_emd", right: view, flag, words: "Payment not found", all }, id);
    } catch (e) {
      if (![403, 404].includes(e.status)) throw e;
      return { projectId: null, canView: false };
    }
    return {
      projectId: g.tender.filed_under,
      // The picture shows the whole number.
      canView: can(a, depositEnter),
      canAttach: mayAttach(a, g.row),
      attachmentKinds: ["INSTRUMENT"],
      canRemove: false,
      onAttach: (_kind, link) => g.s.save("tdr_emd", { file_id: link.file_id }, g.s.find("tdr_emd", id)),
    };
  },
});
export const routes = [
  ["get", "/bd/emd", view, (d, a, r) => depositList(d, a, r.query)],
  ["get", "/bd/emd/ageing", view, (d, a) => depositAgeing(d, a)],
  ["get", "/bd/emd/:id", view, (d, a, r) => depositRecord(d, a, r.params.id)],
  ["post", "/bd/deposits/:id/settle", depositEnter, (d, a, r) => settleDeposit(d, a, r.params.id, r.body)],
];
