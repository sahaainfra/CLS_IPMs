import {
  adjustStates,
  countStates,
  grnStates,
  issueStates,
  openingFlag,
  openingStates,
  returnStates,
} from "../../../shared/stores.js";
import { isEnabled } from "../core/flags.js";
import { testedCodes } from "../mdm/testMarks.js";
import { offset, store } from "../updates/store.js";
import { registerCloseItem } from "../updates/close.js";
import { categoryOf } from "./holds.js";
// The month close of Stores: what the Storekeeper finishes before the month is
// final. What stays open from an earlier month is there again.
const common = {
  department: "Stores",
  module: "inv",
  ownerDesignation: "SK",
  perProject: true,
  enabled: ({ db, config }, c) => isEnabled(db, openingFlag, config.mode, c),
};
// The last day of a month.
const endOf = (period) => offset(offset(period + "-28", 4).slice(0, 7) + "-01", -1);
const item = (code, title, lines) =>
  registerCloseItem({
    ...common,
    code: "inv." + code,
    title,
    check: (period, projectId, ctx) => ({
      lines: lines({
        s: store(ctx, { companyId: ctx.c }),
        projectId,
        period,
        first: period + "-01",
        last: endOf(period),
      }),
    }),
  });
const over = "'REJECTED','WITHDRAWN','CANCELLED'";
const papers = [
  ["inv_grns", "received_on", "POSTED", grnStates],
  ["inv_issue_slips", "day", "POSTED", issueStates],
  ["inv_returns", "day", "POSTED", returnStates],
  ["inv_adjustments", "substr(created_at,1,10)", "APPROVED", adjustStates],
  ["inv_opening_stock", "as_of", "APPROVED", openingStates],
];
item("papers", "Receipts, issues, returns and adjustments posted", (g) =>
  papers.flatMap(([table, day, done, words]) =>
    g.s
      .all(
        `SELECT reference,state FROM ${table} WHERE company_id=? AND project_id=? AND ${day}<=? AND state NOT IN ('${done}',${over}) AND deleted_at IS NULL ORDER BY reference`,
        g.s.c,
        g.projectId,
        g.last,
      )
      .map((r) => r.reference + " · " + (words[r.state] ?? r.state)),
  ),
);
item("no-po", "Material without a PO settled", (g) => {
  const open = g.s.all(
    `SELECT id,reference FROM inv_grns WHERE company_id=? AND project_id=? AND kind='AWAITED' AND state='POSTED' AND settled_on IS NULL
     AND received_on<=? AND deleted_at IS NULL ORDER BY reference`,
    g.s.c,
    g.projectId,
    g.last,
  );
  return [
    ...open.map((r) => r.reference + " · PO awaited"),
    ...g.s
      .all(
        `SELECT d.reference,i.name FROM inv_grn_lines l JOIN inv_grns d ON d.id=l.grn_id JOIN mdm_items i ON i.id=l.item_id
         WHERE l.company_id=? AND d.project_id=? AND d.state='POSTED' AND d.settled_on IS NULL AND l.rate_source='NONE' AND l.provisional_rate=0
         AND d.received_on<=? AND l.deleted_at IS NULL AND d.deleted_at IS NULL ORDER BY d.reference,l.position`,
        g.s.c,
        g.projectId,
        g.last,
      )
      .map((r) => r.reference + " · " + r.name + " · Rate to be given"),
  ];
});
// The project that waits for the material clears it.
item("transit", "Transfers in transit received", (g) =>
  g.s
    .all(
      "SELECT reference FROM inv_transfers WHERE company_id=? AND to_project_id=? AND state='DISPATCHED' AND dispatched_on<=? AND deleted_at IS NULL ORDER BY reference",
      g.s.c,
      g.projectId,
      g.last,
    )
    .map((r) => r.reference + " · In transit"),
);
item("counts", "Stock counted in every store", (g) => [
  ...g.s
    .all(
      `SELECT p.code FROM inv_stores p WHERE p.company_id=? AND p.project_id=? AND p.state='ACTIVE' AND p.deleted_at IS NULL
       AND EXISTS (SELECT 1 FROM inv_stock_moves m WHERE m.store_id=p.id AND m.company_id=p.company_id AND m.moved_on<=? AND m.deleted_at IS NULL
        GROUP BY m.item_id HAVING sum(m.in_milli-m.out_milli)>0)
       AND NOT EXISTS (SELECT 1 FROM inv_counts c WHERE c.store_id=p.id AND c.state='POSTED' AND c.deleted_at IS NULL
        AND substr(c.counted_at,1,10) BETWEEN ? AND ?) ORDER BY p.code`,
      g.s.c,
      g.projectId,
      g.last,
      g.first,
      g.last,
    )
    .map((r) => r.code + " · No stock count in the month"),
  ...g.s
    .all(
      `SELECT reference,state FROM inv_counts WHERE company_id=? AND project_id=? AND substr(counted_at,1,10)<=? AND state NOT IN ('POSTED',${over}) AND deleted_at IS NULL ORDER BY reference`,
      g.s.c,
      g.projectId,
      g.last,
    )
    .map((r) => r.reference + " · " + (countStates[r.state] ?? r.state)),
]);
// Cement and steel: every day on which they moved lies in an approved
// reconciliation of that material.
item("reconciliation", "Cement and steel reconciled", (g) =>
  g.s
    .all(
      `SELECT DISTINCT i.id,i.code,i.name,i.project_id FROM inv_stock_moves m JOIN mdm_items i ON i.id=m.item_id
       WHERE m.company_id=? AND m.project_id=? AND m.moved_on BETWEEN ? AND ? AND m.doc_type<>'INV_OPENING' AND m.deleted_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM inv_reconciliation_lines l JOIN inv_reconciliations r ON r.id=l.reconciliation_id
        WHERE l.item_id=m.item_id AND r.company_id=m.company_id AND r.state='APPROVED' AND (r.store_id IS NULL OR r.store_id=m.store_id)
        AND m.moved_on BETWEEN r.from_on AND r.to_on AND l.deleted_at IS NULL AND r.deleted_at IS NULL)
       ORDER BY i.name`,
      g.s.c,
      g.projectId,
      g.first,
      g.last,
    )
    .filter((i) => testedCodes.includes(categoryOf(g, i)?.code))
    .map((i) => i.name + " · Not reconciled"),
);
