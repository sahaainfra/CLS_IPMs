// The papers of Machinery in the chain of the money.
import { defineDocument, defineLinks } from "../fin/docLinks.js";
import { billPath, billType } from "../../../shared/serviceBills.js";
import { visitView } from "../../../shared/serviceVisits.js";
defineDocument(billType, {
  module: "plant",
  label: "Repair or service bill",
  table: "plant_service_bills",
  right: visitView,
  page: billPath,
  steps: { MACHINE: "BILL" },
  no: (r) => r.number,
  day: (r) => r.invoice_date,
  amount: (r) => r.total_paise,
  settled: (r) => r.paid_paise ?? 0,
  due: (r) => r.due_on,
  state: (r) => (r.approved_at ? "APPROVED" : undefined),
  party: (s, r) => r.firm_name,
});
// One table holds the hire agreements and the hire bills.
defineDocument("PLANT_ACTION", {
  module: "plant",
  label: "Hire bill of a machine",
  table: "plant_actions",
  where: "kind='hire-bill'",
  right: "plant.fleet.costs",
  page: "/plant/hire-bill",
  steps: { MACHINE: "BILL" },
  no: (r) => r.number,
  day: (r) => r.through_on ?? r.day,
});
defineDocument("PLANT_HIRE_AGREEMENT", {
  module: "plant",
  label: "Hire agreement",
  table: "plant_actions",
  where: "kind='hire-agreements'",
  papers: () => ["PLANT_ACTION"],
  right: "plant.fleet.costs",
  page: "/plant/hire-agreements",
  steps: { MACHINE: "AGREEMENT" },
  no: (r) => r.number,
  day: (r) => r.day,
  amount: () => null,
});
defineLinks(
  "plant_actions",
  `SELECT a.id source_id,a.project_id,'PLANT_HIRE_AGREEMENT' from_type,a.agreement_id from_id,'PLANT_ACTION' to_type,a.id to_id
   FROM plant_actions a WHERE a.company_id=?1 AND (?2 IS NULL OR a.id=?2) AND a.kind='hire-bill' AND a.agreement_id IS NOT NULL AND a.deleted_at IS NULL`,
);
