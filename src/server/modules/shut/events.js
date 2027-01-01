// What Shuttering tells the budget, Accounts and the later steps.
import { shutAlerts } from "../../../../seeds/base/approval-alert-catalogue-shut.js";
import { defineEvent, registerFinalAct } from "../../platform/events/index.js";
const paper = ["docType", "docId", "docNo", "projectId"],
  money = [...paper, "amountPaise", "postingDate"];
defineEvent("shut.move.posted", {
  module: "shut",
  fields: ["projectId", "docId", "docNo", "kind"],
});
for (const { docType, event } of shutAlerts) {
  defineEvent(event, { module: "shut", fields: paper });
  registerFinalAct(docType, event);
}
// Money for Accounts: ordinary stock that became shuttering, shuttering that
// went to another project, own pieces that are lost or scrapped, and what is
// passed of the bill of a hirer.
for (const name of ["pieces.taken", "transfer.dispatched", "loss.valued", "hire_bill.passed"])
  defineEvent("shut." + name, { module: "shut", fields: money, money: true });
