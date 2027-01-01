// The events of Quality that enter the books.
import {
  definePostingCheck,
  definePostingEvent,
} from "../fin/posting/registry.js";
const module = "qa",
  step = 20;
definePostingEvent("qa.post.ncr_rework_cost", {
  module,
  step,
  label: "Own cost of putting an NCR right",
  read: ({ row }) => ({
    common: {
      wbs: row.wbs_code,
      costCode: row.cost_code,
      budgetLine: row.budget_line,
      reference: row.doc_no,
    },
    parts: [{ figure: "value", amountPaise: row.amount_paise }],
  }),
});
definePostingEvent("qa.post.ncr_backcharge", {
  module,
  step,
  label: "NCR charged to a subcontractor",
  memo: "The debit note posts it once, with the bill that recovers it",
});
definePostingEvent("qa.post.supplier_rejection", {
  module,
  step,
  label: "NCR charged to a supplier",
  memo: "The debit note to the supplier posts it once",
});
definePostingEvent("qa.post.plant_concrete_rejection", {
  module,
  step,
  label: "Load of concrete refused at the pour",
  read: ({ row }) => ({
    common: { reference: row.doc_no },
    parts: [{ figure: "amount", amountPaise: row.amount_paise }],
  }),
});
definePostingEvent("qa.post.testing_accrual", {
  module,
  step,
  label: "Laboratory test done and not billed",
  read: ({ s, row }) => {
    const order = s.find("qa_test_requests", row.doc_id);
    return {
      common: { wbs: order?.wbs_code ?? null, reference: row.doc_no },
      parts: [{ figure: "amount", amountPaise: row.amount_paise }],
    };
  },
});
definePostingCheck({
  module,
  label: "Laboratory test done and not billed",
  sql: `SELECT id,reference no,project_id project,amount_paise amount FROM qa_test_requests WHERE company_id=?1 AND state='DONE' AND amount_paise>0 AND done_on BETWEEN ?2 AND ?3 AND deleted_at IS NULL`,
  events: ["qa.post.testing_accrual"],
  figures: ["amount"],
  side: "DR",
});
definePostingCheck({
  module,
  label: "Own cost of putting an NCR right",
  sql: `SELECT id,reference no,project_id project,posted_cost_paise amount FROM qa_ncrs WHERE company_id=?1 AND status='CLOSED' AND posted_cost_paise>0
   AND date(closed_at,'+330 minutes') BETWEEN ?2 AND ?3 AND deleted_at IS NULL`,
  events: ["qa.post.ncr_rework_cost"],
  figures: ["value"],
  side: "DR",
});
