// The events of Procurement and of supplier bills that the books wait for.
import { awaitPostingEvent } from "../fin/posting/registry.js";
awaitPostingEvent("proc.advance.paid", {
  module: "proc",
  step: 15,
  label: "Advance paid to a supplier",
  act: "Accounts pays the advance of the order",
});
awaitPostingEvent("ap.invoice.matched", {
  module: "fin",
  step: 23,
  label: "Supplier invoice matched",
  act: "Accounts matches the invoice with the order and the receipt",
});
