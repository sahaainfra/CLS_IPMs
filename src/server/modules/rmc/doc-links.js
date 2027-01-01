// The papers of the Concrete plant that wait for the books.
import { defineDocument } from "../fin/docLinks.js";
import { rmcView } from "../../../shared/rmc.js";
defineDocument("RMC_BATCH", {
  module: "rmc",
  label: "Concrete batch",
  table: "rmc_batches",
  right: rmcView,
  no: (r) => r.number,
  day: (r) => r.day,
  amount: (r) => r.cost_paise,
});
