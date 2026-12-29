// The events of Site work that enter the books.
import {
  definePostingCheck,
  definePostingEvent,
} from "../fin/posting/registry.js";
import { subcontractor } from "../fin/posting/parts.js";
import { paidLabour } from "../../../shared/site.js";
const module = "site",
  step = 19,
  read = ({ s, row, payload }) => ({
    common: {
      wbs: row.wbs_code,
      costCode: row.cost_code,
      budgetLine: row.budget_line,
      partner: subcontractor(s, payload.subcontractorId),
    },
    parts: [{ figure: "value", amountPaise: row.amount_paise }],
  });
// One paper sends one event for each WBS code and cost code. A correction takes the
// older paper back with negative ones: they make a journal of their own.
definePostingEvent("site.post.labour_cost", {
  module,
  step,
  label: "Daily labour approved",
  group: (row) =>
    row.amount_paise < 0 ? "site.labour.reversed" : "site.labour",
  read,
});
// The bill of the work takes it back with a negative one.
definePostingEvent("site.post.work_done_accrual", {
  module,
  step,
  label: "Work of a subcontractor measured and not billed",
  read,
});
definePostingEvent("site.post.hindrance_claim", {
  module,
  step,
  label: "Idle labour and machines of a hindrance",
  memo: "It is kept for the claim on the client",
});
definePostingCheck({
  module,
  label: "Daily labour approved",
  sql: `SELECT d.id,d.reference no,d.project_id project,CASE WHEN d.reversed_at IS NOT NULL THEN 0 ELSE (SELECT coalesce(sum(l.amount_paise),0) FROM site_daily_labour_lines l WHERE l.labour_id=d.id AND l.category IN ('${paidLabour.join("','")}') AND l.deleted_at IS NULL) END amount
   FROM site_daily_labour d WHERE d.company_id=?1 AND d.state='APPROVED' AND d.day BETWEEN ?2 AND ?3 AND d.deleted_at IS NULL
   AND EXISTS(SELECT 1 FROM core_posting_queue q WHERE q.event_name='site.post.labour_cost' AND q.doc_id=d.id)`,
  events: ["site.post.labour_cost"],
  figures: ["value"],
  side: "DR",
});
