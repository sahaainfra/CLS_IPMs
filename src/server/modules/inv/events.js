import { defineEvent } from "../../platform/events/index.js";
// What Stores tells the budget, Procurement and the later steps. The events
// inv.grn.posted, inv.grn.order_linked, inv.grn.value_replaced, inv.issue.posted,
// inv.return.posted, inv.transfer.received, inv.adjust.posted and the two of a
// value reduction are defined where they are read.
for (const name of [
  "inv.grn.rejected",
  "inv.transfer.dispatched",
  "inv.reorder.suggested",
  "inv.scrap.recorded",
  "inv.reconciliation.approved",
])
  defineEvent(name, { module: "inv", fields: ["projectId", "docNo"] });
