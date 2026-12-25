import { adjustType } from "../../../shared/stores.js";
import { emit, queuePosting } from "../../platform/events/index.js";
import { placeIn } from "./adjustments.js";
import { share } from "./posting.js";
// What Finance took off the value of an item in a store: its opening figure and
// the approved months, less what left with the stock. The stock is at cost.
export const reducedOf = (s, storeId, itemId) =>
  s.one(
    `SELECT (SELECT coalesce(sum(l.reduction_paise),0) FROM inv_opening_lines l JOIN inv_opening_stock o ON o.id=l.opening_id
       WHERE l.company_id=?1 AND l.store_id=?2 AND l.item_id=?3 AND o.state='APPROVED' AND l.deleted_at IS NULL AND o.deleted_at IS NULL)
     +(SELECT coalesce(sum(l.posted_paise),0) FROM inv_value_reduction_lines l JOIN inv_value_reductions d ON d.id=l.reduction_id
       WHERE l.company_id=?1 AND l.store_id=?2 AND l.item_id=?3 AND d.state='APPROVED' AND l.deleted_at IS NULL)
     -(SELECT coalesce(sum(amount_paise),0) FROM inv_reduction_releases WHERE company_id=?1 AND store_id=?2 AND item_id=?3 AND deleted_at IS NULL) AS n`,
    s.c,
    storeId,
    itemId,
  ).n;
// Where a reduction is booked: the item's line in the budget, and the accounts
// of its category in the finance set-up.
export function bookedOn(g, itemId, eventId, amountPaise) {
  const { s } = g,
    item = s.find("mdm_items", itemId),
    place = placeIn(g, item),
    accounts = s.one(
      `SELECT e.code AS expense,p.code AS provision FROM mdm_item_profiles i JOIN fin_category_mappings m ON m.company_id=i.company_id
       JOIN fin_accounts e ON e.id=m.expense_account_id LEFT JOIN fin_accounts p ON p.id=m.provision_account_id, json_each(m.item_categories) j
       WHERE i.company_id=? AND i.id=? AND j.value=i.category_code AND m.deleted_at IS NULL LIMIT 1`,
      s.c,
      itemId,
    );
  return {
    eventId,
    itemId,
    item: item.name,
    wbsCode: place.wbs_code,
    costCode: place.cost_code,
    budgetLine: place.budget_line_id,
    expenseAccount: accounts?.expense ?? null,
    provisionAccount: accounts?.provision ?? null,
    amountPaise,
  };
}
// Stock leaves at cost. The same part of its reduction leaves with it, so that
// it is not counted twice. A write-off keeps it: only the rest is its loss.
export function releaseReduction(g, doc, line, outMilli, haveMilli, movedOn) {
  const { s, deps, actor } = g,
    paise = reducedOf(s, line.storeId, line.itemId),
    part = paise > 0 ? share(paise, outMilli, haveMilli) : 0;
  if (!part) return 0;
  const projectId = s.find("inv_stores", line.storeId).project_id,
    id = s.save("inv_reduction_releases", {
      project_id: projectId,
      store_id: line.storeId,
      item_id: line.itemId,
      doc_type: doc.docType,
      doc_id: doc.docId,
      doc_no: doc.docNo,
      line_id: line.lineId,
      moved_on: movedOn,
      quantity_milli: outMilli,
      amount_paise: part,
    });
  if (doc.docType === adjustType) return part;
  const event = {
    projectId,
    docNo: doc.docNo,
    docId: doc.docId,
    amountPaise: -part,
    lines: [bookedOn({ ...g, projectId }, line.itemId, id, -part)],
  };
  queuePosting(deps, actor, {
    eventId: emit(deps, actor, "inv.value_reduction.released", event),
    module: "inv",
    eventName: "inv.value_reduction.released",
    docType: doc.docType,
    docId: doc.docId,
    docNo: doc.docNo,
    projectId,
    amountPaise: -part,
    postingDate: movedOn,
  });
  return part;
}
