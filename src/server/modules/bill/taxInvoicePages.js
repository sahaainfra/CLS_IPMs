// The reading side of the tax invoices (ERP-139): the register, one invoice with its notes,
// its bill and its certificate, and the paper itself (CLS/BIL/F-30, F-31 and F-32).
import { billsPath, homeView } from "../../../shared/bill.js";
import { certsPath } from "../../../shared/billCert.js";
import { docKinds, invoiceCreate, invoiceFlag as flag, invoiceFormats, invoicesPath, invoiceType, invoiceView, momentOrder, notePapers, noteReasons } from "../../../shared/billInvoice.js";
import { billPageBuilt } from "../../../shared/billPages.js";
import { fullDate } from "../../../shared/longDate.js";
import { lastFour } from "../../../shared/payments.js";
import { linkCode } from "../../platform/print/checkCode.js";
import { printPaper } from "../core/documentFormats.js";
import { check, valid } from "../eng/validators.js";
import { registerSalesPapers } from "../fin/books/books.js";
import { sum } from "./calc.js";
import { providerReady } from "./eInvoice.js";
import { receivedOn, taxesTaken } from "./receiptPages.js";
import { billProjects, billScope, flagOn, may, recordScope } from "./service.js";
import { certificateOf, fresh, invoicedNow, invoiceOf, missingOf, momentOf, notesOn, readInvoice } from "./taxInvoices.js";
import { rulesIfApproved } from "./tracker.js";
const page = 50,
  name = (g, id) => (id ? (g.s.person(id)?.name ?? null) : null);
// Where the money of the bill stands, in one word.
const moneyState = (g, bill) =>
  bill.state !== "CERTIFIED"
    ? "WAITING"
    : bill.client_state === "PAID"
      ? "PAID"
      : receivedOn(g, bill.id).some((r) => r.state === "APPROVED")
        ? "PART"
        : bill.payment_due_on && bill.payment_due_on < g.day
          ? "OVERDUE"
          : "OPEN";
const billOf = (g, row) => g.s.find("bill_bills", row.bill_id);
const line = (g, row) => {
  const x = readInvoice(g, row.id),
    bill = billOf(g, row);
  return {
    ...x,
    gstPaise: x.cgstPaise + x.sgstPaise + x.igstPaise,
    bill: bill.reference,
    clientName: x.parties.to.name,
    invoiceNo: row.invoice_id ? g.s.find("bill_tax_invoices", row.invoice_id).reference : null,
    money: moneyState(g, bill),
  };
};
// The bills that reached the moment of their invoice and have none.
const withoutInvoice = (g, opt) =>
  g.s
    .all(
      "SELECT * FROM bill_bills WHERE company_id=? AND project_id=? AND state IN ('SUBMITTED','CERTIFIED') AND gross_paise>0 AND deleted_at IS NULL ORDER BY period_to,reference",
      g.s.c,
      g.projectId,
    )
    .map((bill) => ({ bill, certificate: certificateOf(g, bill.id) }))
    .filter(({ bill, certificate }) => certificate?.source !== "EARLIER" && certificate?.certified_paise !== 0 && momentOrder.indexOf(momentOf(bill, certificate)) >= momentOrder.indexOf(opt("invoice_on")) && !invoiceOf(g, bill))
    .map(({ bill }) => ({ id: bill.id, projectId: g.projectId, reference: bill.reference, state: bill.state, amountPaise: bill.certified_paise ?? bill.gross_paise, on: bill.certified_on ?? bill.submitted_on }));
export function listInvoices(deps, { actor, query: q = {} }) {
  const scopes = billProjects(deps, actor, q.projectId, invoiceView, flag).map((p) => billScope(deps, actor, p.code, invoiceView, flag)),
    of = new Map(scopes.map((g) => [g.projectId, g])),
    at = Math.max(1, Number.parseInt(q.page, 10) || 1),
    { s } = scopes[0],
    codes = JSON.stringify(scopes.map((g) => g.projectId)),
    where = "company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND state<>'CANCELLED' AND deleted_at IS NULL",
    rules = scopes.map((g) => [g, rulesIfApproved(g)]).filter(([, r]) => r);
  return {
    today: scopes[0].day,
    page: at,
    size: page,
    total: s.one(`SELECT count(*) n FROM bill_tax_invoices WHERE ${where}`, s.c, codes).n,
    // What waits for a person stands first, then the newest paper.
    rows: s
      .all(`SELECT * FROM bill_tax_invoices WHERE ${where} ORDER BY state<>'APPROVED' DESC,coalesce(invoice_on,created_at) DESC,reference DESC LIMIT ? OFFSET ?`, s.c, codes, page, (at - 1) * page)
      .map((r) => line(of.get(r.project_id), r)),
    due: rules.flatMap(([g, r]) => (may(g, invoiceCreate) ? withoutInvoice(g, r.opt) : [])),
    projects: rules.map(([g, r]) => ({ projectId: g.projectId, projectName: g.projects[0].name, madeOn: r.opt("invoice_on"), eInvoice: r.opt("e_invoice") === true })),
    provider: providerReady(deps),
  };
}
export function getInvoice(deps, r) {
  check(valid(r.params.id), 422, "Choose an invoice");
  const { row, ...g } = recordScope(deps, r.actor, "bill_tax_invoices", r.params.id, invoiceView, flag),
    bill = billOf(g, row),
    certificate = certificateOf(g, bill.id),
    invoice = row.doc_kind === "INVOICE" ? row : g.s.find("bill_tax_invoices", row.invoice_id),
    { terms, opt } = rulesIfApproved(g),
    now = invoicedNow(g, fresh(g, invoice)),
    gstTds = certificate ? sum(JSON.parse(certificate.deductions_json).filter((l) => l.kind === "GST_TDS")) : 0,
    draft = ["DRAFT", "RETURNED"].includes(row.state);
  return {
    ...line(g, row),
    today: g.day,
    projectName: g.projects[0].name,
    approvedBy: name(g, row.approved_by),
    approvedAt: row.approved_at,
    billState: bill.state,
    billLink: may(g, homeView) ? `${billsPath}?${new URLSearchParams({ project: g.projectId, id: bill.id })}` : null,
    certificate: certificate && { id: certificate.id, reference: certificate.reference, on: certificate.certified_on, certifiedPaise: certificate.certified_paise, link: `${certsPath}?${new URLSearchParams({ project: g.projectId, id: certificate.id })}` },
    notes: notesOn(g, invoice.id).map((n) => line(g, n)),
    // The invoice with its notes. The client's GST TDS on this bill is kept for the credit
    // that Accounts claims (GSTR-7 match, ERP-145).
    after: { taxablePaise: now.taxable, totalPaise: now.taxable + now.cgst + now.sgst + now.igst },
    gstTdsPaise: gstTds,
    gstTdsPaid: certificate ? sum(taxesTaken(g, { from: certificate.certified_on, to: g.day }).filter((t) => t.kind === "GST_TDS" && t.where === "PAYMENT" && receivedOn(g, bill.id).some((x) => x.reference === t.no))) : 0,
    eInvoice: opt("e_invoice") === true,
    provider: providerReady(deps),
    docType: invoiceType,
    can: {
      submit: draft && may(g, invoiceCreate),
      drop: draft && row.doc_kind !== "INVOICE" && may(g, invoiceCreate),
      note: row.doc_kind === "INVOICE" && row.state === "APPROVED" && terms.gstBp != null && terms.gstBp !== now.bp && may(g, invoiceCreate),
      irn: row.state === "APPROVED" && row.irn_state === "PENDING" && providerReady(deps) && may(g, invoiceCreate),
      print: row.state === "APPROVED",
    },
    rateNow: terms.gstBp,
  };
}
// The way from a bill or a certificate to its invoice, for a person who may read it.
export function invoiceLink(g, bill) {
  if (!billPageBuilt(invoicesPath) || !flagOn(g.deps, g.actor, flag) || !may(g, invoiceView)) return null;
  const row = invoiceOf(g, bill);
  return row && { id: row.id, reference: row.reference, state: row.state, link: `${invoicesPath}?${new URLSearchParams({ project: g.projectId, id: row.id })}` };
}
// ---------- the paper ----------
// Our bank account of this project, or the main one. Only the last four digits are printed.
function bankOf(g) {
  const b = g.s.one(
    `SELECT f.number_last4,f.projects,b.bank,b.branch,b.ifsc FROM fin_bank_accounts f JOIN mdm_banks b ON b.id=f.bank_id WHERE f.company_id=?1 AND f.state='ACTIVE' AND f.account_type<>'DEPOSIT' AND f.deleted_at IS NULL
     AND (f.is_main=1 OR EXISTS(SELECT 1 FROM json_each(f.projects) j WHERE j.value=?2)) ORDER BY EXISTS(SELECT 1 FROM json_each(f.projects) j WHERE j.value=?2) DESC,f.code LIMIT 1`,
    g.s.c,
    g.projectId,
  );
  return b
    ? [
        ["Bank", [b.bank, b.branch].filter(Boolean).join(", ")],
        ["IFSC", b.ifsc],
        ["Account", lastFour(b.number_last4)],
      ]
    : [["Bank", "As in the contract"]];
}
export async function printInvoice(deps, r) {
  const { row: kept, ...g } = recordScope(deps, r.actor, "bill_tax_invoices", r.params.id, invoiceView, flag),
    row = fresh(g, kept),
    note = row.doc_kind !== "INVOICE",
    p = JSON.parse(row.parties_json),
    bill = billOf(g, row),
    certificate = row.certification_id ? g.s.find("bill_certifications", row.certification_id) : null,
    invoice = note ? g.s.find("bill_tax_invoices", row.invoice_id) : null,
    { terms } = rulesIfApproved(g),
    day = row.invoice_on ? fullDate(row.invoice_on) : "",
    word = docKinds[row.doc_kind],
    // A note is a paper under the same rules as its invoice.
    missing = [...missingOf(g, row), ...(row.reference ? [] : ["number"])];
  check(!note || !missing.length, 422, word + ": missing " + missing.join(", "));
  return printPaper(deps, r.actor, {
    formatNo: invoiceFormats[row.doc_kind],
    docType: invoiceType,
    docId: row.id,
    projectId: g.projectId,
    issued: row.state === "APPROVED",
    // The registration of the project, which may be another one than that of the head office.
    gstin: p.from.gstin,
    q: r.query ?? {},
    data: {
      number: row.reference ?? "",
      date: day,
      client: p.to,
      shipTo: { name: p.project.name, address: p.project.place, state: p.placeState },
      interState: p.inter,
      reverseCharge: false,
      // Without its IRN the paper is refused where the e-invoice is on.
      eInvoice: row.irn_state !== "NOT_NEEDED",
      ...(row.irn && {
        irn: [
          ["IRN", row.irn],
          ["Ack. number", row.ack_no],
          ["Ack. date", row.ack_on],
        ],
        qr: linkCode(row.irn_qr),
      }),
      ...(note && { labels: { details: "NOTE DETAILS", contract: "AGAINST", terms: "REASON" } }),
      details: [
        [word + " number", row.reference ?? ""],
        ["Date", day],
        ["Our GSTIN", `${p.from.gstin} (${p.from.state})`],
        ["Reverse charge", "No"],
      ],
      contract: [
        ...(note ? [["Tax invoice", invoice.reference + " of " + fullDate(invoice.invoice_on)]] : []),
        ["Agreement", terms.contractNo],
        ["Bill", bill.reference],
        ["Bill period", fullDate(bill.period_from) + " to " + fullDate(bill.period_to)],
        ...(certificate ? [["Certified", certificate.reference + " of " + fullDate(certificate.certified_on)]] : []),
      ],
      lines: [
        {
          name: row.description,
          detail: note ? noteReasons[row.reason] : g.projects[0].name + ", " + bill.reference,
          hsn: row.sac_code,
          qty: 1000,
          unit: "lump sum",
          rate: row.taxable_paise,
          amount: row.taxable_paise,
          gstBp: row.gst_bp,
          tax: { cgst: row.cgst_paise, sgst: row.sgst_paise, igst: row.igst_paise },
        },
      ],
      showTaxTable: true,
      bank: bankOf(g),
      declaration: note
        ? [noteReasons[row.reason], row.reason_words].filter(Boolean).join(". ") + "."
        : (terms.paymentDays ? `Payment within ${terms.paymentDays} days of the certification, as per the agreement. ` : "") + "We declare that this invoice shows the actual price of the services described and that all particulars are true.",
      people: [
        {
          role: "Authorised signatory",
          // The one from before the ERP was signed on its own paper.
          name: row.source === "EARLIER" ? "Signed on the first paper" : (name(g, row.approved_by) ?? ""),
          designation: "Accounts Manager",
          state: row.state === "APPROVED" ? "signed" : "waiting",
          at: row.state === "APPROVED" ? day : "",
        },
      ],
    },
  });
}
// The sales register of the books (ERP-161): each issued paper on its day, a credit note with
// a minus. A note shows the number and the day of its invoice.
registerSalesPapers((g, { from, to }) =>
  g.s
    .all(
      `SELECT i.*,o.reference invoice_no,o.invoice_on invoice_date,
        (SELECT j.number FROM fin_journals j WHERE j.company_id=i.company_id AND j.source_id=i.id AND j.source_type=CASE i.doc_kind WHEN 'CREDIT' THEN '${notePapers.CREDIT}' WHEN 'DEBIT' THEN '${notePapers.DEBIT}' ELSE '${invoiceType}' END AND j.kind<>'REVERSAL' ORDER BY j.number DESC LIMIT 1) journal
       FROM bill_tax_invoices i LEFT JOIN bill_tax_invoices o ON o.id=i.invoice_id
       WHERE i.company_id=?1 AND i.state='APPROVED' AND i.invoice_on BETWEEN ?2 AND ?3 AND i.project_id IN (SELECT value FROM json_each(?4)) AND i.deleted_at IS NULL ORDER BY i.invoice_on,i.doc_kind<>'INVOICE',i.gstin_from,i.reference`,
      g.s.c,
      from,
      to,
      JSON.stringify(g.codes),
    )
    .map((r) => {
      const sign = r.doc_kind === "CREDIT" ? -1 : 1;
      return {
        id: r.id,
        day: r.invoice_on,
        number: r.reference,
        type: { INVOICE: "SI", CREDIT: "CN", DEBIT: "DN" }[r.doc_kind],
        project: r.project_id,
        party: JSON.parse(r.parties_json).to.name,
        partyGstin: r.gstin_to,
        ourGstin: r.gstin_from,
        invoiceNo: r.invoice_no ?? r.reference,
        invoiceDate: r.invoice_date ?? r.invoice_on,
        journal: r.journal,
        taxablePaise: sign * r.taxable_paise,
        cgstPaise: sign * r.cgst_paise,
        sgstPaise: sign * r.sgst_paise,
        igstPaise: sign * r.igst_paise,
        totalPaise: sign * r.total_paise,
        creditPaise: 0,
        credit: "NONE",
      };
    }),
);
export const routes = [
  ["get", "/bill/tax-invoices", invoiceView, listInvoices],
  ["get", "/bill/tax-invoices/:id", invoiceView, getInvoice],
  ["get", "/bill/tax-invoices/:id/print", invoiceView, printInvoice],
];
