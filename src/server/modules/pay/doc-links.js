// The papers of Payroll in the chain of the money. Their figures need the salary
// right of the project.
import { defineDocument, defineLinks } from "../fin/docLinks.js";
const type = (kind) => "PAY_" + kind.replaceAll("-", "_").toUpperCase();
for (const [kind, label, step] of [
  ["runs", "Salary run", "RUN"],
  ["wage-runs", "Wage run", "RUN"],
  ["fnf", "Final settlement", "RUN"],
  ["contractor-wages", "Contractor wages", "RUN"],
  ["compliance", "Statutory filing", "RUN"],
  ["registers", "Bonus or gratuity", "RUN"],
  ["posting", "Salary payment", "PAYMENT"],
])
  defineDocument(type(kind), {
    module: "pay",
    label,
    table: "pay_documents",
    where: `kind='${kind}'`,
    right: "pay.run.view",
    money: "pay.salary.view",
    page: "/payroll/" + kind,
    steps: { PAYROLL: step },
    no: (r) => r.doc_no,
    day: (r) => r.effective_on,
  });
defineLinks(
  "pay_documents",
  `SELECT p.id source_id,p.project_id,'PAY_'||upper(replace(r.kind,'-','_')) from_type,r.id from_id,'PAY_POSTING' to_type,p.id to_id,p.amount_paise
   FROM pay_documents p JOIN pay_documents r ON r.id=p.source_id
   WHERE p.company_id=?1 AND (?2 IS NULL OR p.id=?2) AND p.kind='posting' AND p.deleted_at IS NULL`,
);
