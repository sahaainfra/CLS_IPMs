// The events of Client billing that enter the books.
import {
  awaitPostingEvent,
  definePostingCheck,
  definePostingEvent,
} from "../fin/posting/registry.js";
import { partnerOf } from "../fin/posting/parts.js";
const module = "bill",
  step = 22;
const deductions = [
  "gst",
  "retention",
  "security",
  "advance",
  "secured_paid",
  "secured_recovered",
  "tds",
  "gst_tds",
  "cess",
  "withheld",
  "advance_interest",
];
const certified = ({ s, row }) => {
  const split = JSON.parse(row.tax_split);
  return {
    common: { partner: partnerOf(s, row.party) },
    parts: [
      { figure: "value", amountPaise: row.amount_paise },
      { figure: "receivable", amountPaise: split.receivable ?? 0 },
      { figure: "difference", amountPaise: split.difference ?? 0 },
      ...deductions.map((k) => ({ figure: k, amountPaise: split[k] ?? 0 })),
    ],
  };
};
definePostingEvent("bill.post.client_bill_certified", {
  module,
  step,
  label: "Client bill certified",
  read: certified,
});
definePostingEvent("bill.post.escalation_certified", {
  module,
  step,
  label: "Escalation bill certified",
  read: certified,
});
// The party of these is the client; the figures are the whole amount, or for a deduction
// the kind of cost that it is (ERP-135).
const whole = ({ s, row }) => ({ common: { partner: partnerOf(s, row.party), reference: row.doc_no }, parts: [] });
definePostingEvent("bill.post.advance_received", {
  module,
  step,
  label: "Advance received from the client",
  read: whole,
});
definePostingEvent("bill.post.withheld_refund", {
  module,
  step,
  label: "Withheld money refunded by the client",
  read: whole,
});
definePostingEvent("bill.post.client_deduction", {
  module,
  step,
  label: "Deduction of the client",
  read: ({ s, row }) => ({
    common: { partner: partnerOf(s, row.party), reference: row.doc_no },
    parts: [
      { figure: "value", amountPaise: row.amount_paise },
      ...Object.entries(JSON.parse(row.tax_split)).map(([figure, amountPaise]) => ({ figure, amountPaise })),
    ],
  }),
});
// What the client gives back of the retention and the deposit (ERP-140).
definePostingEvent("bill.post.retention_release", {
  module,
  step,
  label: "Retention released by the client",
  read: whole,
});
definePostingEvent("bill.post.sd_release", {
  module,
  step,
  label: "Security deposit released by the client",
  read: whole,
});
definePostingEvent("bill.post.guarantee_charges", {
  module,
  step,
  label: "Bank charges on a guarantee",
  memo: "Accounts enters the charges from the bank",
});
// The tax invoice and its notes (ERP-139): each tax, the GST that waited on the certified
// bills, and what a note changes in the money and the value.
for (const [event, label] of [
  ["bill.invoice.issued", "Tax invoice issued"],
  ["bill.post.credit_note", "Credit note to the client"],
  ["bill.post.debit_note", "Debit note to the client"],
]) {
  definePostingEvent(event, {
    module,
    step,
    label,
    read: ({ s, row }) => ({
      common: { partner: partnerOf(s, row.party), reference: row.doc_no },
      parts: Object.entries(JSON.parse(row.tax_split)).map(([figure, amountPaise]) => ({ figure, amountPaise })),
    }),
  });
  const kind = { "bill.invoice.issued": "INVOICE", "bill.post.credit_note": "CREDIT", "bill.post.debit_note": "DEBIT" }[event];
  definePostingCheck({
    module,
    label,
    sql: `SELECT id,reference no,project_id project,cgst_paise+sgst_paise+igst_paise amount FROM bill_tax_invoices WHERE company_id=?1 AND doc_kind='${kind}' AND source='ERP' AND state='APPROVED' AND invoice_on BETWEEN ?2 AND ?3 AND deleted_at IS NULL`,
    events: [event],
    figures: ["cgst", "sgst", "igst"],
    side: kind === "CREDIT" ? "DR" : "CR",
  });
}
// The receipt of a client (ERP-168): the money on our bank account, and what its advice took
// off beyond the certificate. The taxes are ours to claim, the cess is a cost, and anything
// else stays with the client as money withheld until it is settled.
definePostingEvent("bill.post.receipt_memo", {
  module,
  step,
  label: "Receipt from the client",
  read({ s, row }) {
    const r = s.find("bill_receipts", row.doc_id),
      advice = JSON.parse(r.advice_deductions_json),
      of = (...codes) => advice.filter((d) => codes.includes(d.code ?? "OTHER")).reduce((n, d) => n + d.amountPaise, 0),
      bank =
        r.bank_account_id &&
        s.one("SELECT a.code FROM fin_bank_accounts b JOIN fin_accounts a ON a.id=b.account_id WHERE b.company_id=? AND b.id=?", s.c, r.bank_account_id);
    return {
      common: { partner: partnerOf(s, row.party), reference: r.bank_ref },
      parts: [
        { figure: "banked", amountPaise: r.amount_paise, accounts: { BANK: bank?.code ?? null } },
        { figure: "tds", amountPaise: of("TDS") },
        { figure: "gst_tds", amountPaise: of("GST_TDS") },
        { figure: "cess", amountPaise: of("CESS") },
        { figure: "kept_back", amountPaise: of("OTHER") },
        { figure: "client", amountPaise: r.amount_paise + advice.reduce((n, d) => n + d.amountPaise, 0) },
      ],
    };
  },
});
definePostingEvent("bill.post.wip_memo", {
  module,
  step,
  label: "Work done and not billed",
  memo: "It is kept for the revenue of the month",
});
for (const [name, label, act] of [
  [
    "bill.invoice.cancelled",
    "Tax invoice cancelled",
    "Client billing cancels the tax invoice",
  ],
])
  awaitPostingEvent(name, { module, step, label, act });
definePostingCheck({
  module,
  label: "Receipts from clients",
  sql: `SELECT id,reference no,project_id project,amount_paise amount FROM bill_receipts WHERE company_id=?1 AND source='ERP' AND state='APPROVED' AND received_on BETWEEN ?2 AND ?3 AND deleted_at IS NULL`,
  events: ["bill.post.receipt_memo"],
  figures: ["banked"],
  side: "DR",
});
// A certification of before the ERP stands in the opening figures of its project.
definePostingCheck({
  module,
  label: "Client bills certified",
  sql: `SELECT c.bill_id id,b.reference no,c.project_id project,c.certified_paise amount FROM bill_certifications c JOIN bill_bills b ON b.id=c.bill_id
   WHERE c.company_id=?1 AND c.source='ERP' AND c.state='ACCEPTED' AND c.certified_on BETWEEN ?2 AND ?3 AND c.deleted_at IS NULL`,
  events: ["bill.post.client_bill_certified", "bill.post.escalation_certified"],
  figures: ["value"],
  side: "CR",
});
definePostingCheck({
  module,
  label: "Advances received from clients",
  sql: `SELECT id,reference no,project_id project,amount_paise amount FROM bill_advance_receipts WHERE company_id=?1 AND state='APPROVED' AND received_on BETWEEN ?2 AND ?3 AND deleted_at IS NULL`,
  events: ["bill.post.advance_received"],
  figures: ["amount"],
  side: "DR",
});
definePostingCheck({
  module,
  label: "Retention and deposits released by clients",
  sql: `SELECT id,reference no,project_id project,released_paise amount FROM bill_security_requests WHERE company_id=?1 AND state IN ('RELEASED','CLOSED') AND released_paise IS NOT NULL AND answered_on BETWEEN ?2 AND ?3 AND deleted_at IS NULL`,
  events: ["bill.post.retention_release", "bill.post.sd_release"],
  figures: ["amount"],
  side: "DR",
});
