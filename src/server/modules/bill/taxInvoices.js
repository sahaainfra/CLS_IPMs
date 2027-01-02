// The GST tax invoice of a client bill and the credit and debit notes on it (ERP-139).
// Nobody types a figure: the taxable value and the tax are those of the certificate, or of
// the bill until the client has certified it. The server drafts at the moment that the
// company chose (bill.opt.invoice_on), the Accounts Manager approves, and the number is
// taken with the approval, so that no number is ever lost.
import { homeView } from "../../../shared/bill.js";
import {
  docKinds,
  invoiceApprove,
  invoiceCreate,
  invoiceFlag as flag,
  invoiceFormats,
  invoicesPath,
  invoiceType,
  invoiceView,
  momentOrder,
  notePapers,
  noteReasons,
} from "../../../shared/billInvoice.js";
import { financialYear } from "../../../shared/numbering.js";
import { gstStateNames } from "../../../shared/partners.js";
import { missingInvoiceParts } from "../../../shared/print/paper.js";
import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { dropPaper, paperResolver, sendForApproval } from "../engg/papers.js";
import { partnerOf } from "../fin/posting/parts.js";
import { registrationOf } from "../inv/transferGst.js";
import { taxBook } from "../mdm/tax.js";
import { own } from "../proj/provision.js";
import { atomic, instant } from "../updates/store.js";
import { shareOf } from "./calc.js";
import { clientGstin, splitOf } from "./deductions.js";
import { postMoney, tell } from "./events.js";
import { contractRules } from "./options.js";
import { changeNet } from "./receipts.js";
import { billScope, flagOn, online, recordScope, textOf } from "./service.js";
const table = "bill_tax_invoices",
  parse = JSON.parse,
  amounts = ["taxable", "cgst", "sgst", "igst"],
  open = ["DRAFT", "RETURNED"],
  signOf = (row) => (row.doc_kind === "CREDIT" ? -1 : 1);
// ---------- where the figures come from ----------
// The certificate of this bill that counts. One from before the ERP says so itself.
export const certificateOf = (g, billId) =>
  g.s.one(
    "SELECT * FROM bill_certifications WHERE company_id=? AND bill_id=? AND stage='CERTIFIED' AND state='ACCEPTED' AND deleted_at IS NULL",
    g.s.c,
    billId,
  );
const stateOf = (gstin) => (gstin ? { code: gstin.slice(0, 2), name: gstStateNames[gstin.slice(0, 2)] ?? "" } : null);
// Who supplies, who receives, where, and under which SAC: from the registration of the
// project (Step 14), the partner master, the project and the terms of the contract.
function partiesOf(g, terms, on) {
  const ours = registrationOf(g.s, g.projectId, on),
    party = partnerOf(g.s, terms.client),
    details = party?.code
      ? parse(g.s.one("SELECT details FROM mdm_catalog WHERE company_id=? AND page='partners' AND code=? AND deleted_at IS NULL", g.s.c, party.code)?.details ?? "{}")
      : {},
    to = clientGstin(g, terms.client) ?? "",
    [project] = g.projects,
    sac = terms.sacCode ?? "";
  return {
    from: { gstin: ours?.gstin ?? "", state: ours?.state_name ?? "", address: ours?.address ?? "" },
    to: { name: party?.name ?? "", address: details.city ?? "", gstin: to, state: stateOf(to)?.name ?? "" },
    project: { name: project.name, place: project.place ?? "" },
    // By the two registrations, as on the bill (deductions.js).
    placeState: to ? `${stateOf(to).name} (${stateOf(to).code})` : "",
    inter: !!to && !!ours && ours.gstin.slice(0, 2) !== to.slice(0, 2),
    sac,
    description: sac ? (taxBook(g.s, g.projectId, on).hsn.get(sac)?.name ?? "") : "",
  };
}
const split = (taxable, bp, inter) => {
  const tax = shareOf(taxable, bp ?? 0),
    s = splitOf(tax, !inter);
  return { taxable, cgst: s.cgstPaise ?? 0, sgst: s.sgstPaise ?? 0, igst: s.igstPaise ?? 0 };
};
const total = (x) => amounts.reduce((n, k) => n + x[k], 0),
  taxOf = (x) => x.cgst + x.sgst + x.igst,
  columns = (x) => ({ ...Object.fromEntries(amounts.map((k) => [k + "_paise", x[k]])), total_paise: total(x) }),
  figuresIn = (row) => Object.fromEntries(amounts.map((k) => [k, row[k + "_paise"]]));
// The bill as an invoice states it now. The GST line of the bill holds the taxable value and
// the rate; the secured advance is in it only where the option says so.
function billFigures(g, bill, on = g.day) {
  const { terms } = contractRules(g),
    certificate = certificateOf(g, bill.id),
    gst = parse(certificate?.deductions_json ?? bill.deductions_json).find((l) => l.kind === "GST"),
    parties = partiesOf(g, terms, on),
    bp = gst?.bp ?? null;
  return { certificate, parties, bp, ...split(gst?.basePaise ?? certificate?.certified_paise ?? bill.gross_paise, bp, parties.inter) };
}
const fields = (x) => ({
  ...columns(x),
  gst_bp: x.bp,
  gstin_from: x.parties.from.gstin || null,
  gstin_to: x.parties.to.gstin || null,
  place_state: x.parties.placeState || null,
  sac_code: x.parties.sac || null,
  description: x.parties.description || null,
  parties_json: JSON.stringify(x.parties),
});
// ---------- the invoice of a bill and its notes ----------
// Every revision of a bill has one number, and the bill one invoice.
export const invoiceOf = (g, bill) =>
  g.s.one(
    `SELECT i.* FROM bill_tax_invoices i JOIN bill_bills b ON b.id=i.bill_id WHERE i.company_id=? AND i.project_id=? AND b.reference=?
     AND i.doc_kind='INVOICE' AND i.state<>'CANCELLED' AND i.deleted_at IS NULL ORDER BY i.created_at DESC LIMIT 1`,
    g.s.c,
    g.projectId,
    bill.reference,
  ) ?? null;
export const notesOn = (g, invoiceId) =>
  g.s.all("SELECT * FROM bill_tax_invoices WHERE company_id=? AND invoice_id=? AND state<>'CANCELLED' AND deleted_at IS NULL ORDER BY created_at,rowid", g.s.c, invoiceId);
// What the invoice and its notes state together, and the rate that counts after them.
export function invoicedNow(g, row) {
  const notes = notesOn(g, row.id),
    sum = figuresIn(row);
  for (const n of notes) for (const k of amounts) sum[k] += signOf(n) * n[k + "_paise"];
  return { ...sum, bp: notes.findLast((n) => n.reason === "RATE")?.gst_bp ?? row.gst_bp };
}
// The bill against its invoice. The rate of the invoice stays until a note changes it.
function gapOf(g, row, bill) {
  const now = invoicedNow(g, row),
    due = split(billFigures(g, bill).taxable, now.bp, parse(row.parties_json).inter);
  return Object.fromEntries(amounts.map((k) => [k, due[k] - now[k]]));
}
// The same with another rate on what is invoiced.
function rateGap(g, row, bp) {
  const now = invoicedNow(g, row),
    due = split(now.taxable, bp, parse(row.parties_json).inter);
  return Object.fromEntries(amounts.map((k) => [k, due[k] - now[k]]));
}
// A note is the next draft on an invoice. `gap` is signed: what the invoice says too little.
function draftNote(g, row, { bill, reason, gap, bp = invoicedNow(g, row).bp, words = null }) {
  const sign = Math.sign(total(gap));
  if (!sign) return null;
  check(Object.hasOwn(noteReasons, reason) && amounts.every((k) => gap[k] * sign >= 0), 422, "Check the amounts of the note");
  const x = Object.fromEntries(amounts.map((k) => [k, Math.abs(gap[k])]));
  return g.s.save(table, {
    project_id: g.projectId,
    doc_kind: sign < 0 ? "CREDIT" : "DEBIT",
    bill_id: bill.id,
    certification_id: certificateOf(g, bill.id)?.id ?? null,
    invoice_id: row.id,
    moment: row.moment,
    reason,
    reason_words: words,
    ...fields({ ...x, bp, parties: parse(row.parties_json) }),
    owed_paise: { RATE: taxOf(x), SETTLEMENT: total(x) }[reason] ?? 0,
  });
}
// The final bill is settled at another value than it was certified (ERP-142). `taxablePaise` is
// signed: what the client pays more, or less, before GST.
export function settlementNote(g, billId, taxablePaise, words) {
  const bill = own(g, "bill_bills", billId),
    row = invoiceOf(g, bill);
  check(row?.state === "APPROVED", 409, "A note is made on an issued invoice");
  const x = split(Math.abs(taxablePaise), invoicedNow(g, row).bp, parse(row.parties_json).inter);
  return draftNote(g, row, { bill, reason: "SETTLEMENT", words, gap: Object.fromEntries(amounts.map((k) => [k, Math.sign(taxablePaise) * x[k]])) });
}
const draftInvoice = (g, bill, moment) => {
  const x = billFigures(g, bill);
  return x.taxable
    ? g.s.save(table, { project_id: g.projectId, doc_kind: "INVOICE", bill_id: bill.id, certification_id: x.certificate?.id ?? null, moment, ...fields(x) })
    : null;
};
// The bill was sent, certified or paid. The invoice is drafted at the moment of the company,
// or at the next one when that was passed. An invoice that is there already follows the bill:
// a draft takes the new figures, and one on its way or issued gets a note.
export function invoiceAt(g, moment, billId) {
  if (!flagOn(g.deps, g.actor, flag)) return null;
  const bill = own(g, "bill_bills", billId),
    at = contractRules(g).opt("invoice_on"),
    row = invoiceOf(g, bill);
  if (row && moment !== "PAYMENT") {
    const links = { bill_id: bill.id, certification_id: certificateOf(g, bill.id)?.id ?? null };
    if (open.includes(row.state)) return g.s.save(table, { ...links, ...fields(billFigures(g, bill)) }, row);
    const note = draftNote(g, row, { bill, reason: moment === "CERTIFICATION" ? "CERTIFICATION" : "REVISION", gap: gapOf(g, row, bill) });
    g.s.save(table, links, row);
    return note ?? row.id;
  }
  // The invoice of a certificate from before the ERP was made on paper.
  if (row || certificateOf(g, bill.id)?.source === "EARLIER" || momentOrder.indexOf(moment) < momentOrder.indexOf(at)) return row?.id ?? null;
  return draftInvoice(g, bill, moment);
}
// ---------- by hand ----------
// Which moment a bill has reached, for an invoice that was not drafted by itself.
export const momentOf = (bill, certificate) =>
  !certificate
    ? bill.state === "SUBMITTED"
      ? "SUBMISSION"
      : null
    : bill.client_state === "PAID"
      ? "PAYMENT"
      : "CERTIFICATION";
export function createInvoice(deps, r) {
  online(r.body);
  const { actor, body: b = {} } = r;
  if (b.invoiceId) return createNote(deps, r);
  const { row: bill, ...g } = recordScope(deps, actor, "bill_bills", b.billId, invoiceCreate, flag),
    certificate = certificateOf(g, bill.id),
    moment = momentOf(bill, certificate);
  check(certificate?.source !== "EARLIER", 409, "The invoice of this bill was made before the ERP");
  check(moment, 409, "Only a bill that went to the client gets an invoice");
  check(!invoiceOf(g, bill), 409, "This bill has its tax invoice already");
  check(momentOrder.indexOf(moment) >= momentOrder.indexOf(contractRules(g).opt("invoice_on")), 409, "The invoice is made later: see the billing settings");
  return atomic(deps.db, () => {
    const id = draftInvoice(g, bill, moment);
    check(id, 409, "Nothing is certified on this bill");
    return readInvoice(g, id);
  });
}
// A note for a difference that is there, or for the rate of the contract now. The server
// works out the amounts; the person says which invoice and why.
function createNote(deps, r) {
  const { body: b } = r,
    { row, ...g } = recordScope(deps, r.actor, table, b.invoiceId, invoiceCreate, flag),
    words = textOf(b.words, "Say it in words", { needed: true, most: 500 });
  check(row.doc_kind === "INVOICE" && row.state === "APPROVED", 409, "A note is made on an issued invoice");
  check(["RATE", "CERTIFICATION", "REVISION"].includes(b.reason), 422, "Choose the reason of the note");
  const bill = own(g, "bill_bills", row.bill_id),
    bp = b.reason === "RATE" ? contractRules(g).terms.gstBp : undefined;
  check(b.reason !== "RATE" || (bp != null && bp !== invoicedNow(g, row).bp), 409, "The rate of the contract is the rate of this invoice");
  return atomic(deps.db, () => {
    const id = draftNote(g, row, { bill, reason: b.reason, words, bp, gap: bp === undefined ? gapOf(g, row, bill) : rateGap(g, row, bp) });
    check(id, 409, "The invoice says what the bill says: no note is needed");
    return readInvoice(g, id);
  });
}
export function dropNote(deps, r, key) {
  online(r.body);
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, invoiceCreate, flag);
  check(row.doc_kind !== "INVOICE" && open.includes(row.state), 409, "Only the draft of a note is dropped");
  return atomic(deps.db, () => {
    dropPaper(g, invoiceType, row.id, key);
    g.s.save(table, { state: "CANCELLED", reason_words: textOf(r.body?.reason, "Give a reason", { needed: true, most: 500 }) }, row);
    return readInvoice(g, row.id);
  });
}
// ---------- approval ----------
// What the law wants on the paper and nobody entered yet. The number, the day and the
// signature come with the approval.
export function missingOf(g, row) {
  const p = parse(row.parties_json);
  return missingInvoiceParts({
    company: { name: "-", address: "-", gstin: p.from.gstin },
    number: "-",
    date: "-",
    people: ["-"],
    client: p.to,
    shipTo: { name: p.project.name, state: p.placeState },
    interState: p.inter,
    reverseCharge: false,
    lines: [{ name: row.description, hsn: row.sac_code, qty: 1, unit: "-", amount: row.taxable_paise, gstBp: row.gst_bp }],
  });
}
// A draft is always as the bill and the masters are now.
export const fresh = (g, row) =>
  row.doc_kind === "INVOICE" && open.includes(row.state) ? { ...row, ...fields(billFigures(g, g.s.find("bill_bills", row.bill_id))) } : row;
export function submitInvoice(deps, r, key) {
  online(r.body);
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, invoiceCreate, flag);
  check(open.includes(row.state), 409, "Only a draft is sent for approval");
  const now = fresh(g, row),
    missing = missingOf(g, now),
    bill = g.s.find("bill_bills", row.bill_id);
  check(!missing.length, 422, "Tax invoice: missing " + missing.join(", "));
  check(row.doc_kind === "INVOICE" || g.s.find(table, row.invoice_id).state === "APPROVED", 409, "The invoice is approved before its note");
  return atomic(deps.db, () => {
    // The draft has the newest figures, so a note that waited for it says nothing more.
    if (row.doc_kind === "INVOICE")
      for (const n of notesOn(g, row.id)) g.s.save(table, { state: "CANCELLED", reason_words: "The invoice has the new figures" }, n);
    g.s.save(table, { ...(row.doc_kind === "INVOICE" && fields(billFigures(g, bill))), state: "SUBMITTED", sent_back: null }, row);
    sendForApproval(g, { type: invoiceType, id: row.id, number: bill.reference + " · " + docKinds[row.doc_kind], amount: now.total_paise }, key);
    return readInvoice(g, row.id);
  });
}
// TI/26-27/0041 and CDN-26-27/0001: one run for each registration and financial year, at
// most 16 characters. It moves inside the save of the approval only.
const numberOf = (kind, fy, n) => (kind === "INVOICE" ? `TI/${fy}/` : `CDN-${fy}/`) + String(n).padStart(4, "0");
const counterOf = (g, gstin, fy, kind) =>
  g.s.one("SELECT * FROM bill_invoice_counters WHERE company_id=? AND gstin=? AND fy=? AND kind=? AND deleted_at IS NULL", g.s.c, gstin, fy, kind);
const yearOf = (day) => financialYear(new Date(day + "T12:00:00+05:30")).slice(2);
function takeNumber(g, row, day) {
  const fy = yearOf(day),
    kind = row.doc_kind === "INVOICE" ? "INVOICE" : "NOTE",
    c = counterOf(g, row.gstin_from, fy, kind),
    n = c?.next_no ?? 1;
  g.s.save("bill_invoice_counters", c ? { next_no: n + 1 } : { gstin: row.gstin_from, fy, kind, next_no: n + 1 }, c);
  return numberOf(kind, fy, n);
}
function issue(deps, x, row) {
  const g = billScope(deps, x.actor, x.projectId, homeView, flag),
    { opt } = contractRules(g),
    bill = own(g, "bill_bills", row.bill_id),
    note = row.doc_kind !== "INVOICE",
    reference = takeNumber(g, row, g.day),
    f = figuresIn(row),
    tax = taxOf(f);
  g.s.save(
    table,
    {
      state: "APPROVED",
      reference,
      invoice_on: g.day,
      approved_by: g.s.me,
      approved_at: instant(deps),
      // Without a provider it stays pending: nothing leaves the ERP (eInvoice.js).
      irn_state: opt("e_invoice") ? "PENDING" : "NOT_NEEDED",
    },
    row,
  );
  if (row.owed_paise) changeNet(g, bill, signOf(row) * row.owed_paise, g.day);
  const paper = {
    docType: notePapers[row.doc_kind] ?? invoiceType,
    docId: row.id,
    docNo: reference,
    postingDate: g.day,
    amountPaise: row.total_paise,
    party: contractRules(g).terms.client,
    taxSplit: {
      cgst: f.cgst,
      sgst: f.sgst,
      igst: f.igst,
      // The GST of a certified bill waits on its own account until the invoice is made. A
      // note that changes what the client owes goes to the client, and the value with it.
      gst: row.owed_paise ? 0 : tax,
      ...(note && { value: row.owed_paise ? f.taxable : 0, receivable: row.owed_paise }),
    },
  };
  if (note) postMoney(g, row.doc_kind === "CREDIT" ? "credit_note" : "debit_note", paper);
  else tell(g, "invoice.issued", { costCode: "CLIENT", ...paper });
  tell(g, "invoice.approved", { docId: row.id, docNo: reference, kind: row.doc_kind, billId: bill.id, on: g.day });
}
export function invoiceResolver(deps) {
  const paper = invoicePaper(deps);
  return {
    ...paper,
    beforeAction(actor, x, task, action, body) {
      check(action !== "approve" || can(actor, invoiceApprove, { projectId: x.project_id }), 403, "Client billing access denied");
      paper.beforeAction(actor, x, task, action, body);
    },
  };
}
const invoicePaper = (deps) =>
  paperResolver(deps, {
    type: invoiceType,
    table,
    right: invoiceView,
    flag,
    waiting: "SUBMITTED",
    withdrawReturned: true,
    link: (x) => `${invoicesPath}?project=${x.project_id}&id=${x.doc_id}`,
    approved: (g, row) => issue(deps, g, row),
    returned: (g, row, remark) => g.s.save(table, { state: remark ? "RETURNED" : "DRAFT", sent_back: remark ?? null }, row),
    send: submitInvoice,
  });
// ---------- before the ERP ----------
// An invoice that was issued on paper: its number, its day and the figures of its
// certificate. The count of its registration goes on after it. Nothing is posted again.
export function recordEarlierInvoice(deps, r) {
  const { body: b = {} } = r,
    { row: bill, ...g } = recordScope(deps, r.actor, "bill_bills", b.billId, invoiceCreate, flag),
    x = billFigures(g, bill, b.on),
    fy = yearOf(b.on),
    n = Number(String(b.number ?? "").split("/").at(-1));
  check(x.certificate?.source === "EARLIER" && !invoiceOf(g, bill), 409, "Only a bill from before the ERP");
  check(valid(b.number) && Number.isSafeInteger(n) && numberOf("INVOICE", fy, n) === b.number, 422, "Enter the number");
  return atomic(deps.db, () => {
    const id = g.s.save(table, {
        project_id: g.projectId,
        doc_kind: "INVOICE",
        bill_id: bill.id,
        certification_id: x.certificate.id,
        moment: "CERTIFICATION",
        ...fields(x),
        reference: b.number,
        invoice_on: b.on,
        state: "APPROVED",
        source: "EARLIER",
      }),
      c = counterOf(g, x.parties.from.gstin, fy, "INVOICE");
    if (!c || c.next_no <= n) g.s.save("bill_invoice_counters", c ? { next_no: n + 1 } : { gstin: x.parties.from.gstin, fy, kind: "INVOICE", next_no: n + 1 }, c);
    return id;
  });
}
export function readInvoice(g, id) {
  const r = fresh(g, g.s.find(table, id)),
    p = parse(r.parties_json);
  return {
    id: r.id,
    version: r.version,
    projectId: g.projectId,
    kind: r.doc_kind,
    formatNo: invoiceFormats[r.doc_kind],
    billId: r.bill_id,
    certificationId: r.certification_id,
    invoiceId: r.invoice_id,
    moment: r.moment,
    reason: r.reason,
    words: r.reason_words,
    reference: r.reference,
    on: r.invoice_on,
    parties: { from: p.from, to: p.to, project: p.project, placeState: p.placeState },
    inter: p.inter,
    sac: r.sac_code,
    description: r.description,
    gstBp: r.gst_bp,
    taxablePaise: r.taxable_paise,
    cgstPaise: r.cgst_paise,
    sgstPaise: r.sgst_paise,
    igstPaise: r.igst_paise,
    totalPaise: r.total_paise,
    state: r.state,
    sentBack: r.sent_back,
    irnState: r.irn_state,
    irn: r.irn,
    ackNo: r.ack_no,
    ackOn: r.ack_on,
    source: r.source,
    missing: open.includes(r.state) ? missingOf(g, r) : [],
  };
}
export const routes = [
  ["post", "/bill/tax-invoices", invoiceCreate, createInvoice, 201],
  ["post", "/bill/tax-invoices/:id/submit", invoiceCreate, submitInvoice],
  ["post", "/bill/tax-invoices/:id/drop", invoiceCreate, dropNote],
];
