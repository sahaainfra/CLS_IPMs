import { defineEvent } from "../../platform/events/index.js";
import { defineFinalActs } from "../../platform/workflow/companyPapers.js";
import { resultAlert } from "../../../../seeds/base/approval-alert-catalogue-10.js";
// The last yes on every paper of tenders, and the entry of a bid result.
defineFinalActs("bd");
defineEvent(resultAlert.event, {
  module: "bd",
  fields: ["docType", "docId", "docNo", "projectId", "tenderId"],
});
// Every step of money goes to Accounts once, through the shared posting queue.
// `projectId` is the project the tender is filed under, or its own once it is won.
export const postings = [
  "tender_fee_paid",
  "emd_paid",
  "emd_refunded",
  "emd_forfeited",
  "emd_to_security",
  "bg_issued",
  "bg_released",
  "bid_cost",
].map((name) => "bd.post." + name);
for (const name of postings)
  defineEvent(name, {
    module: "bd",
    money: true,
    fields: [
      "docType",
      "docId",
      "docNo",
      "projectId",
      "tenderId",
      "party",
      "costCode",
      "amountPaise",
      "postingDate",
    ],
  });
