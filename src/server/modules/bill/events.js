// What Client billing tells the other modules, and what it posts to Accounts.
// Every event is emitted inside the save that it belongs to. The names of the
// whole step stand here, so that a later prompt only emits its own.
import { defineEvent, emit } from "../../platform/events/index.js";
const events = {
  "mb.approved": ["projectId", "docId", "docNo", "quantityMilli"],
  "client_bill.submitted": ["projectId", "docId", "docNo", "grossPaise", "on"],
  // Corrected before the certification: the next revision is a draft again.
  "client_bill.revised": ["projectId", "docId", "docNo", "revision", "reason"],
  // One step of the client: checked, recommended or certified.
  "client_bill.step": ["projectId", "docId", "docNo", "step", "on"],
  "certification.accepted": ["projectId", "docId", "docNo", "billId", "certifiedPaise", "on"],
  // ERP-138. The docId of client_bill.paid and payment.short is the bill.
  "certification.disputed": ["projectId", "docId", "docNo", "billId", "amountPaise"],
  "dispute.decided": ["projectId", "docId", "docNo", "billId", "amountPaise"],
  "receipt.approved": ["projectId", "docId", "docNo", "amountPaise", "on"],
  "client_bill.paid": ["projectId", "docId", "docNo", "on"],
  // ERP-139
  "invoice.approved": ["projectId", "docId", "docNo", "kind", "billId", "on"],
  "payment.short": ["projectId", "docId", "docNo", "receiptId", "shortPaise", "on"],
  "gate.held": ["projectId", "docId", "docNo", "gate", "sourceNo", "amountPaise"],
  "gate.released": ["projectId", "docId", "docNo", "gate", "sourceNo", "amountPaise"],
};
for (const [name, fields] of Object.entries(events))
  defineEvent("bill." + name, { module: "bill", fields });
// Each waits in core_posting_queue once, after its approval. What the net is
// made of stands in taxSplit, in paise.
for (const name of [
  "client_bill_certified",
  "escalation_certified",
  "credit_note",
  "debit_note",
  "advance_received",
  "retention_release",
  "sd_release",
  "withheld_refund",
  "receipt_memo",
  "wip_memo",
  "client_deduction",
])
  defineEvent("bill.post." + name, { module: "bill", money: true });
// The tax invoice posts under its own name (ERP-139).
defineEvent("bill.invoice.issued", { module: "bill", money: true });
export const tell = (g, name, payload) =>
  emit(g.deps, g.actor, "bill." + name, { projectId: g.projectId, ...payload });
export const postMoney = (g, name, { party, costCode = "CLIENT", ...doc }) =>
  tell(g, "post." + name, { party, costCode, taxSplit: {}, ...doc });
