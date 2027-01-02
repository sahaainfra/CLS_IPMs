// The money of the client as Accounts reads it (ERP-138): what came, for which bill, what
// the payment advice took off, and what is still short with the client's reason or without.
import { certificationFlag as flag, homeView, receiptRecord, receiptType } from "../../../shared/bill.js";
import { dueOf, shortKinds } from "../../../shared/billCert.js";
import { check } from "../eng/validators.js";
import { own } from "../proj/provision.js";
import { atomic } from "../updates/store.js";
import { sum } from "./calc.js";
import { openBills } from "./receipts.js";
import { billProjects, billScope, clientPaper, dayOf, linkPaper, may, online, textOf } from "./service.js";
import { isShort, shortPayments, shortReasons } from "./tracker.js";
const page = 50;
const view = (g, r, bills, parts) => ({
  id: r.id,
  version: r.version,
  projectId: g.projectId,
  reference: r.reference,
  receivedOn: r.received_on,
  amountPaise: r.amount_paise,
  bankRef: r.bank_ref,
  state: r.state,
  source: r.source,
  note: r.note,
  adviceFileId: r.advice_file_id,
  advice: JSON.parse(r.advice_deductions_json),
  recordedBy: r.created_by ? (g.s.person(r.created_by)?.name ?? null) : null,
  allocations: (parts.get(r.id) ?? []).map((a) => ({ billId: a.bill_id, bill: bills.get(a.bill_id), amountPaise: a.amount_paise, advicePaise: a.advice_paise, shortPaise: a.short_paise })),
});
export function listReceipts(deps, { actor, query: q = {} }) {
  const scopes = billProjects(deps, actor, q.projectId, homeView, flag).map((p) => billScope(deps, actor, p.code, homeView, flag)),
    at = Math.max(1, Number.parseInt(q.page, 10) || 1),
    codes = JSON.stringify(scopes.map((g) => g.projectId)),
    { s } = scopes[0],
    total = s.one("SELECT count(*) n FROM bill_receipts WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL", s.c, codes).n,
    rows = s.all(
      "SELECT * FROM bill_receipts WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ORDER BY received_on DESC,reference DESC LIMIT ? OFFSET ?",
      s.c,
      codes,
      page,
      (at - 1) * page,
    ),
    ids = JSON.stringify(rows.map((r) => r.id)),
    parts = Map.groupBy(s.all("SELECT * FROM bill_receipt_allocations WHERE company_id=? AND receipt_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ORDER BY rowid", s.c, ids), (a) => a.receipt_id),
    bills = new Map(
      s
        .all("SELECT DISTINCT b.id,b.reference FROM bill_bills b JOIN bill_receipt_allocations a ON a.bill_id=b.id WHERE b.company_id=? AND a.receipt_id IN (SELECT value FROM json_each(?))", s.c, ids)
        .map((b) => [b.id, b.reference]),
    ),
    of = new Map(scopes.map((g) => [g.projectId, g]));
  return {
    today: scopes[0].day,
    docType: receiptType,
    page: at,
    size: page,
    total,
    rows: rows.map((r) => view(of.get(r.project_id), r, bills, parts)),
    projects: scopes.map((g) => {
      const open = openBills(g),
        reasons = shortReasons(g, open.map((b) => b.id));
      return {
        projectId: g.projectId,
        projectName: g.projects[0].name,
        // Certified and not paid in full: the bill that was certified first is paid first.
        open: open.map((b) => ({
          id: b.id,
          reference: b.reference,
          certifiedOn: b.certifiedOn,
          dueOn: b.dueOn,
          netPaise: b.netPaise,
          receivedPaise: b.receivedPaise,
          advicePaise: b.advicePaise,
          openPaise: b.openPaise,
          short: isShort(b),
          reason: reasons.get(b.id) ?? null,
          ...dueOf({ dueOn: b.dueOn }, g.day),
        })),
        openPaise: sum(open, "openPaise"),
        shortPaise: sum(open.filter(isShort), "openPaise"),
        can: { record: may(g, receiptRecord) },
      };
    }),
  };
}
// The reason of a short payment, only from a paper of the client. The money stays open:
// it is paid, or its deduction is accepted or disputed.
export function giveReason(deps, r, key) {
  online(r.body);
  const { actor, body: b = {} } = r,
    g = billScope(deps, actor, b.projectId, receiptRecord, flag),
    bill = own(g, "bill_bills", b.billId),
    short = shortPayments(g).find((x) => x.billId === bill.id);
  check(short, 409, "This bill is not short");
  check(Object.hasOwn(shortKinds, b.kind ?? ""), 422, "Choose the reason of the client");
  const file = clientPaper(g, b.fileId, "Attach the client's document");
  return atomic(deps.db, () => {
    const id = g.s.save("bill_short_reasons", {
      project_id: g.projectId,
      bill_id: bill.id,
      kind: b.kind,
      words: textOf(b.words, "Say it in words", { needed: true, most: 500 }),
      told_on: dayOf(b.on, "Check the day", { needed: true, latest: g.day }),
      document_ref: textOf(b.docRef, "Check the number of the document", { most: 80 }),
      file_id: file,
      short_paise: short.shortPaise,
    });
    linkPaper(g, "bill_short_reasons", id, file, bill.reference, key);
    // A letter that is not approved yet says that no reason was given: the next one says it.
    for (const old of g.s.all("SELECT * FROM bill_reminders WHERE company_id=? AND bill_id=? AND kind='SHORT' AND state='DRAFT' AND deleted_at IS NULL", g.s.c, bill.id))
      g.s.save("bill_reminders", { state: "DROPPED", dropped_reason: "The client gave its reason" }, old);
    return shortPayments(g).find((x) => x.billId === bill.id);
  });
}
// The taxes that the client took off, on the certificate and with the payment: for the
// returns of the tax office and the TDS register (ERP-145, Step 23).
export function taxesTaken(g, { from, to }) {
  const taxes = ["TDS", "GST_TDS", "CESS"],
    at = (rows, where) => rows.flatMap((r) => JSON.parse(r.list).filter((d) => taxes.includes(d.code ?? d.kind)).map((d) => ({ kind: d.code ?? d.kind, amountPaise: d.amountPaise, on: r.day, no: r.reference, where })));
  return [
    ...at(
      g.s.all(
        "SELECT b.reference,c.certified_on day,c.deductions_json list FROM bill_certifications c JOIN bill_bills b ON b.id=c.bill_id WHERE c.company_id=? AND c.project_id=? AND c.stage='CERTIFIED' AND c.state='ACCEPTED' AND c.certified_on BETWEEN ? AND ? AND c.deleted_at IS NULL ORDER BY c.certified_on,b.reference",
        g.s.c,
        g.projectId,
        from,
        to,
      ),
      "CERTIFICATE",
    ),
    ...at(
      g.s.all("SELECT reference,received_on day,advice_deductions_json list FROM bill_receipts WHERE company_id=? AND project_id=? AND state='APPROVED' AND received_on BETWEEN ? AND ? AND deleted_at IS NULL ORDER BY received_on,reference", g.s.c, g.projectId, from, to),
      "PAYMENT",
    ),
  ];
}
// What one bill got so far, line by line, for its page.
export const receivedOn = (g, billId) =>
  g.s
    .all(
      "SELECT r.id,r.reference,r.received_on,r.bank_ref,r.state,a.amount_paise,a.advice_paise FROM bill_receipt_allocations a JOIN bill_receipts r ON r.id=a.receipt_id WHERE a.company_id=? AND a.bill_id=? AND a.deleted_at IS NULL AND r.deleted_at IS NULL AND r.state IN ('SUBMITTED','APPROVED') ORDER BY r.received_on,r.reference",
      g.s.c,
      billId,
    )
    .map((r) => ({ id: r.id, reference: r.reference, receivedOn: r.received_on, bankRef: r.bank_ref, state: r.state, amountPaise: r.amount_paise, advicePaise: r.advice_paise }));
export const routes = [
  ["get", "/bill/receipts", homeView, listReceipts],
  ["post", "/bill/short-reasons", receiptRecord, giveReason, 201],
];
