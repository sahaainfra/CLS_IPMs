// The papers of Stores in the chain of the money. A receipt that came before its
// order takes the link when the order is linked, with that word.
import { defineDocument, defineLinks } from "../fin/docLinks.js";
import { nameOf } from "../fin/docParts.js";
import {
  adjustType,
  grnType,
  grnView,
  issueType,
  issuesPath,
  receiptsPath,
  reconType,
  reductionType,
  returnType,
  returnsPath,
  transferType,
  transfersPath,
} from "../../../shared/stores.js";
const module = "inv",
  money = "inv.ledger.view",
  right = "inv.home.view";
defineDocument(grnType, {
  module,
  label: "Goods receipt",
  table: "inv_grns",
  right: grnView,
  money,
  page: receiptsPath,
  steps: { PURCHASE: "RECEIPT" },
  day: (r) => r.received_on,
  party: (s, r) => nameOf(s, "mdm_catalog", r.vendor_id) ?? r.supplier_name,
});
defineDocument(issueType, {
  module,
  label: "Issue slip",
  table: "inv_issue_slips",
  right,
  money,
  page: issuesPath,
  steps: { RECOVERY: "ISSUE" },
  day: (r) => r.day,
  party: (s, r) =>
    nameOf(s, "mdm_catalog", r.subcontractor_id) ?? r.receiver_name,
});
for (const [type, label, table, page, day, more] of [
  [returnType, "Material return", "inv_returns", returnsPath, "day"],
  [
    transferType,
    "Stock transfer",
    "inv_transfers",
    transfersPath,
    "dispatched_on",
  ],
  [
    adjustType,
    "Stock adjustment",
    "inv_adjustments",
    "/inv/adjustments",
    "posted_on",
  ],
  [
    reductionType,
    "Value reduction",
    "inv_value_reductions",
    "/inv/value-reductions",
    "made_on",
    { right: "inv.ageing.view" },
  ],
  [
    reconType,
    "Stock reconciliation",
    "inv_reconciliations",
    "/inv/reconciliations",
    "to_on",
    {
      right: "inv.recon.view",
      steps: { RECOVERY: "RECOVERY" },
      amount: (r) => r.recovery_paise,
    },
  ],
])
  defineDocument(type, {
    module,
    label,
    table,
    right,
    money,
    page,
    day: (r) => r[day],
    ...more,
  });
// The goods that went back to the supplier belong to their receipt.
defineDocument("GRN_RETURN", {
  module,
  label: "Return to the supplier",
  table: "inv_grn_returns",
  right: grnView,
  money,
  no: () => "",
  day: (r) => r.day,
  amount: (r) => r.value_paise,
});
defineDocument("INV_GRN_CLOSE", {
  module,
  label: "Receipt closed without an order",
  table: "inv_grn_closes",
  right: grnView,
  money,
  no: () => "",
});
defineLinks(
  "inv_grns",
  `SELECT g.id source_id,g.project_id,'PROC_ORDER' from_type,g.order_id from_id,'INV_GRN' to_type,g.id to_id,g.amount_paise
   FROM inv_grns g WHERE g.company_id=?1 AND (?2 IS NULL OR g.id=?2) AND g.order_id IS NOT NULL AND g.deleted_at IS NULL`,
);
defineLinks(
  "inv_grn_order_links",
  `SELECT x.id source_id,x.project_id,'PROC_ORDER' from_type,x.order_id from_id,'INV_GRN' to_type,l.grn_id to_id,x.value_paise amount_paise,'LATE_ORDER' note
   FROM inv_grn_order_links x JOIN inv_grn_lines l ON l.id=x.grn_line_id
   WHERE x.company_id=?1 AND (?2 IS NULL OR x.id=?2) AND x.state='ACTIVE' AND x.deleted_at IS NULL`,
);
for (const [source, type] of [
  ["inv_grn_returns", "GRN_RETURN"],
  ["inv_grn_closes", "INV_GRN_CLOSE"],
])
  defineLinks(
    source,
    `SELECT x.id source_id,x.project_id,'INV_GRN' from_type,x.grn_id from_id,'${type}' to_type,x.id to_id
     FROM ${source} x WHERE x.company_id=?1 AND (?2 IS NULL OR x.id=?2) AND x.deleted_at IS NULL`,
  );
