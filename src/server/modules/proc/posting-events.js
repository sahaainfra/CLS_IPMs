// The event of Procurement that the books wait for. Supplier bills are in
// fin/posting-events.js.
import { awaitPostingEvent } from "../fin/posting/registry.js";
awaitPostingEvent("proc.advance.paid", {
  module: "proc",
  step: 15,
  label: "Advance paid to a supplier",
  act: "Accounts pays the advance of the order",
});
