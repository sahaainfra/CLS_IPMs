import { defineEvent } from "../../platform/events/index.js";
// What subcontracts tell the budget, planning, Stores and Accounts.
// ctr.workorder.approved and bill.sub.approved are defined where the budget
// reads them: that is the only way a work order reaches committed.
const fields = ["projectId", "docNo"];
for (const name of [
  "subcontractor.approved",
  "subcontractor.hold_changed",
  "workorder.amended",
  "workorder.closed",
  "workorder.cancelled",
  "jms.checked",
  "jms.reduced",
  "advance.approved",
  "retention.released",
  "debitnote.approved",
  "matrecon.approved",
  "labour.shortfall",
  "nodues.approved",
  "balance.confirmed",
])
  defineEvent("ctr." + name, { module: "ctr", fields });
// Every step of money goes to Accounts once, after its approval, through the
// shared posting queue. The fields are what Accounts posts from.
export const postings = [
  "bill_approved",
  "retention_held",
  "retention_released",
  "security_deposit_held",
  "security_deposit_released",
  "advance_paid",
  "advance_recovered",
  "material_recovered",
  "material_on_charge",
  "debit_note",
  "wages_on_behalf",
  "tds_deducted",
  "labour_cess",
  "other_recovery",
  "net_payable",
  "price_variation",
  "final_bill",
].map((name) => "ctr.post." + name);
for (const name of postings)
  defineEvent(name, {
    module: "ctr",
    money: true,
    fields: [
      ...fields,
      "docType",
      "docId",
      "docOn",
      "amountPaise",
      "postingDate",
      "wbsCode",
      "budgetLineId",
      "costCode",
      "subcontractorId",
      "workOrderId",
      "gst",
      "tds",
    ],
  });
