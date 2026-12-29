// The papers of Projects that enter the books.
import { defineDocument } from "../fin/docLinks.js";
import { clientOf } from "../fin/docParts.js";
defineDocument("PROJ_ADVANCE", {
  module: "proj",
  label: "Advance of the client",
  table: "bill_advances",
  right: "bill.advance.view",
  day: (r) => r.received_on,
  party: clientOf,
});
defineDocument("PROJ_MILESTONE", {
  module: "proj",
  label: "Milestone money",
  table: "proj_milestone_money",
  right: "bill.retention.view",
  no: (r) => r.bill,
  day: (r) => r.posted_on,
  amount: (r) => r.withheld_paise || r.released_paise,
  party: clientOf,
});
