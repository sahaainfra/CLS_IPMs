// The papers of Client billing in the chain of the money.
import { defineDocument, defineLinks } from "../fin/docLinks.js";
import { clientOf } from "../fin/docParts.js";
import { invoicesPath, invoiceType, invoiceView, notePapers } from "../../../shared/billInvoice.js";
import {
  billsPath,
  certificationType,
  homeView,
  measurePath,
  measureType,
  measureView,
  receiptType,
} from "../../../shared/bill.js";
const module = "bill",
  party = clientOf;
defineDocument(measureType, {
  module,
  label: "Measurement for the client",
  table: "bill_mb_entries",
  right: measureView,
  page: measurePath,
  steps: { CLIENT: "MEASURE" },
  day: (r) => r.measured_on,
  amount: () => null,
  party,
});
defineDocument("BILL_CLIENT_BILL", {
  module,
  label: "Client bill",
  table: "bill_bills",
  right: homeView,
  page: billsPath,
  steps: { CLIENT: "BILL" },
  names: ["BILL_BILL"],
  day: (r) => r.submitted_on ?? r.period_to,
  amount: (r) => r.net_paise ?? r.certified_paise ?? r.gross_paise,
  // A bill of an earlier year that the client paid has no papers here.
  settled: (r) => (r.client_state === "PAID" ? Infinity : 0),
  done: ["APPROVED", "SUBMITTED", "CERTIFIED"],
  party,
});
defineDocument(certificationType, {
  module,
  label: "Client certificate",
  table: "bill_certifications",
  right: homeView,
  steps: { CLIENT: "CERTIFICATE" },
  day: (r) => r.certified_on ?? r.recommended_on ?? r.checked_on,
  amount: (r) => r.net_paise ?? r.certified_paise,
  // What the client only checked or recommended is not certified yet.
  state: (r) => (r.stage === "CERTIFIED" ? r.state : "SUBMITTED"),
  due: (r, s) => s.find("bill_bills", r.bill_id)?.payment_due_on ?? null,
  party,
});
defineDocument(receiptType, {
  module,
  label: "Receipt from the client",
  table: "bill_receipts",
  right: homeView,
  steps: { CLIENT: "COLLECTION" },
  names: ["CLIENT_RECEIPT"],
  day: (r) => r.received_on,
  party,
});
// The tax invoice and the notes on it (ERP-139) are rows of one table.
const taxPaper = {
  module,
  table: "bill_tax_invoices",
  right: invoiceView,
  page: invoicesPath,
  day: (r) => r.invoice_on ?? r.created_at.slice(0, 10),
  amount: (r) => r.total_paise,
  party,
};
defineDocument(invoiceType, { ...taxPaper, label: "Tax invoice", steps: { CLIENT: "TAX_INVOICE" }, aside: true });
defineDocument("BILL_CLIENT_NOTE", { ...taxPaper, label: "Credit or debit note to the client", names: Object.values(notePapers) });
defineDocument("CLIENT_BILL", {
  module,
  label: "Client bill in the ledger",
  table: "bill_client_bills",
  right: "fin.receipt.view",
  day: (r) => r.posted_on,
  party,
});
const own = (t) =>
  `${t}.company_id=?1 AND (?2 IS NULL OR ${t}.id=?2) AND ${t}.deleted_at IS NULL`;
defineLinks(
  "bill_mb_entries",
  `SELECT m.id source_id,m.project_id,'BILL_MB' from_type,m.id from_id,'BILL_CLIENT_BILL' to_type,i.bill_id to_id
   FROM bill_mb_entries m JOIN bill_client_bill_items i ON i.id=m.item_id WHERE ${own("m")}`,
);
// The certificate closes the bill, also when the client certifies less.
defineLinks(
  "bill_certifications",
  `SELECT c.id source_id,c.project_id,'BILL_CLIENT_BILL' from_type,c.bill_id from_id,'BILL_CERTIFICATION' to_type,c.id to_id,1 whole
   FROM bill_certifications c WHERE ${own("c")} AND c.state NOT IN ('WITHDRAWN','RETURNED')`,
);
const certificate =
  "(SELECT c.id FROM bill_certifications c WHERE c.bill_id=a.bill_id AND c.stage='CERTIFIED' AND c.state='ACCEPTED' AND c.deleted_at IS NULL ORDER BY c.created_at DESC LIMIT 1)";
defineLinks(
  "bill_receipt_allocations",
  `SELECT a.id source_id,a.project_id,CASE WHEN ${certificate} IS NULL THEN 'BILL_CLIENT_BILL' ELSE 'BILL_CERTIFICATION' END from_type,
     coalesce(${certificate},a.bill_id) from_id,'BILL_RECEIPT' to_type,a.receipt_id to_id,a.amount_paise+a.advice_paise amount_paise
   FROM bill_receipt_allocations a WHERE ${own("a")}`,
);
// An invoice follows the certificate, or the bill while there is none; a note its invoice.
defineLinks(
  "bill_tax_invoices",
  `SELECT i.id source_id,i.project_id,CASE WHEN i.invoice_id IS NOT NULL THEN '${invoiceType}' WHEN i.certification_id IS NULL THEN 'BILL_CLIENT_BILL' ELSE 'BILL_CERTIFICATION' END from_type,
     coalesce(i.invoice_id,i.certification_id,i.bill_id) from_id,CASE WHEN i.invoice_id IS NULL THEN '${invoiceType}' ELSE 'BILL_CLIENT_NOTE' END to_type,i.id to_id
   FROM bill_tax_invoices i WHERE ${own("i")} AND i.state<>'CANCELLED'`,
);
