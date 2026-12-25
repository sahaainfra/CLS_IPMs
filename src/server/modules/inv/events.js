import { defineEvent } from "../../platform/events/index.js";
// What Stores tells the budget, Procurement and the later steps. The events
// inv.grn.posted, inv.grn.order_linked, inv.issue.posted and
// inv.transfer.received are defined where they are read.
for (const name of [
  "inv.grn.rejected",
  "inv.grn.value_replaced",
  "inv.return.posted",
  "inv.transfer.dispatched",
  "inv.adjust.posted",
  "inv.reorder.suggested",
  "inv.scrap.recorded",
  "inv.value_reduction.posted",
  "inv.reconciliation.approved",
])
  defineEvent(name, { module: "inv", fields: ["projectId", "docNo"] });
