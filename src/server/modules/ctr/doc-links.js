// The papers of Subcontracts in the chain of the money.
import { defineDocument, defineLinks } from "../fin/docLinks.js";
import { firmOf } from "../fin/docParts.js";
import {
  advanceType,
  debitNoteType,
  materialType,
  measurementType,
  retentionType,
  subBillType,
  workOrderType,
  workOrderView,
} from "../../../shared/subcontracts.js";
const module = "ctr";
defineDocument(workOrderType, {
  module,
  label: "Work order",
  table: "ctr_work_orders",
  right: workOrderView,
  page: "/ctr/work-orders",
  steps: { SUBCONTRACT: "ORDER" },
  names: ["CTR_WO_RELEASE", "CTR_WO_OPENING"],
  day: (r) => r.ordered_on,
  party: (s, r) => firmOf(s, r),
});
for (const [type, label, table, right, page, more] of [
  [
    measurementType,
    "Joint measurement",
    "ctr_measurements",
    "ctr.jms.view",
    "/ctr/measurements",
    { steps: { SUBCONTRACT: "MEASURE" }, day: (r) => r.measured_to },
  ],
  [
    subBillType,
    "Subcontractor bill",
    "ctr_bills",
    "ctr.subbill.view",
    "/ctr/sub-bills",
    {
      steps: { SUBCONTRACT: "BILL", DEBIT: "BILL", RECOVERY: "BILL" },
      day: (r) => r.billed_on,
      amount: (r) => r.net_paise,
      // A payment of a run is a paper of its own; the rest was paid before.
      settled: (r, s) =>
        (r.paid_paise ?? 0) -
        s.one(
          "SELECT coalesce(sum(settled_paise),0) n FROM fin_pay_lines WHERE company_id=? AND source='CTR_SUB_BILL' AND source_id=? AND state='PAID' AND deleted_at IS NULL",
          s.c,
          r.id,
        ).n,
      due: (r) => r.due_on,
    },
  ],
  [
    debitNoteType,
    "Debit note",
    "ctr_debit_notes",
    "ctr.debitnote.view",
    "/ctr/debit-notes",
    {
      steps: { DEBIT: "DEBIT_NOTE" },
      day: (r) => r.day,
      amount: (r) => r.amount_paise + (r.tax_paise ?? 0),
    },
  ],
  [
    materialType,
    "Material reconciliation",
    "ctr_material_accounts",
    "ctr.matrecon.view",
    "/ctr/material-recons",
    {
      steps: { RECOVERY: "RECOVERY" },
      day: (r) => r.period_to,
      amount: (r) => r.recovery_paise,
    },
  ],
  [
    advanceType,
    "Subcontractor advance",
    "ctr_advances",
    "ctr.advance.view",
    "/ctr/advances",
    { day: (r) => r.approved_on },
  ],
  [
    retentionType,
    "Retention release",
    "ctr_retention_releases",
    "ctr.retention.view",
    "/ctr/retention",
    { day: (r) => r.approved_on },
  ],
])
  defineDocument(type, {
    module,
    label,
    table,
    right,
    page,
    party: firmOf,
    ...more,
  });
const own = (t) =>
  `${t}.company_id=?1 AND (?2 IS NULL OR ${t}.id=?2) AND ${t}.deleted_at IS NULL`;
defineLinks(
  "ctr_measurements",
  `SELECT m.id source_id,m.project_id,'CTR_WO' from_type,m.work_order_id from_id,'CTR_JMS' to_type,m.id to_id,m.amount_paise
   FROM ctr_measurements m WHERE ${own("m")}`,
);
// A line of a bill comes from a measurement, or straight from the order.
defineLinks(
  "ctr_bill_lines",
  `SELECT l.id source_id,l.project_id,CASE WHEN l.measurement_id IS NULL THEN 'CTR_WO' ELSE 'CTR_JMS' END from_type,
     coalesce(l.measurement_id,b.work_order_id) from_id,'CTR_SUB_BILL' to_type,l.bill_id to_id,l.amount_paise
   FROM ctr_bill_lines l JOIN ctr_bills b ON b.id=l.bill_id WHERE ${own("l")}`,
);
defineLinks(
  "ctr_bill_adjustments",
  `SELECT a.id source_id,a.project_id,'CTR_DEBIT_NOTE' from_type,n.id from_id,'CTR_SUB_BILL' to_type,a.bill_id to_id,a.amount_paise
   FROM ctr_bill_adjustments a JOIN ctr_debit_notes n ON n.id=a.source_id WHERE ${own("a")}`,
);
for (const [source, type] of [
  ["ctr_advances", "CTR_ADVANCE"],
  ["ctr_retention_releases", "CTR_RET_RELEASE"],
])
  defineLinks(
    source,
    `SELECT x.id source_id,x.project_id,'CTR_WO' from_type,x.work_order_id from_id,'${type}' to_type,x.id to_id
     FROM ${source} x WHERE ${own("x")}`,
  );
// What the debit note was made for: a failure of quality, or of safety.
defineLinks(
  "ctr_debit_notes",
  `SELECT n.id source_id,n.project_id,CASE n.source_type WHEN 'NCR' THEN 'QA_NCR' ELSE 'HSE_OBSERVATION' END from_type,n.source_id from_id,
     'CTR_DEBIT_NOTE' to_type,n.id to_id,1 whole
   FROM ctr_debit_notes n WHERE ${own("n")} AND n.source_type IN ('NCR','SAFETY')`,
);
// Free material that was not returned: the slip, its reconciliation, the bill.
defineLinks(
  "ctr_material_claims",
  `SELECT c.id source_id,c.project_id,'INV_ISSUE' from_type,i.slip_id from_id,CASE c.kind WHEN 'SMR' THEN 'CTR_MAT_RECON' ELSE 'INV_RECON' END to_type,
     c.source_id to_id
   FROM ctr_material_claims c JOIN inv_issues i ON i.id=c.issue_line_id WHERE ${own("c")}`,
);
defineLinks(
  "ctr_material_accounts",
  `SELECT a.id source_id,a.project_id,'CTR_MAT_RECON' from_type,a.id from_id,'CTR_SUB_BILL' to_type,a.bill_id to_id,a.recovery_paise amount_paise
   FROM ctr_material_accounts a WHERE ${own("a")} AND a.bill_id IS NOT NULL`,
);
