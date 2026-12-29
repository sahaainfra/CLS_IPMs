// The papers of Quality in the chain of the money.
import { defineDocument } from "../fin/docLinks.js";
import { closureType, ncrDone, ncrView, testView } from "../../../shared/qa.js";
defineDocument("QA_NCR", {
  module: "qa",
  label: "NCR",
  table: "qa_ncrs",
  right: ncrView,
  page: "/qa/ncrs",
  steps: { DEBIT: "REASON" },
  names: [closureType],
  day: (r) => r.found_on,
  amount: (r) => r.backcharge_paise,
  state: (r) => (ncrDone.includes(r.status) ? "APPROVED" : r.status),
});
defineDocument("QA_LOT", {
  module: "qa",
  label: "Material lot",
  table: "qa_material_lots",
  right: testView,
  day: (r) => r.received_on ?? r.day,
  amount: () => null,
});
