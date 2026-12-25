import { reorderStates } from "../../../shared/stores.js";
const read = (g, sql, ...args) => g.s.all(sql, g.s.c, g.projectId, ...args);
// Material of approved orders still to come. What the vendor says he brought
// stays here until Stores has received it. An item that is kept in other
// stores only does not belong to the chosen store. The last follow-up may have
// another date than the order.
export const incoming = (g) =>
  read(
    g,
    `SELECT s.id,s.due_on,s.quantity_milli-s.received_milli AS milli,l.item_id,l.unit,i.name AS item,
     o.id AS order_id,o.reference,p.name AS vendor,
     (SELECT f.promised_on FROM proc_followups f WHERE f.company_id=o.company_id AND f.order_id=o.id AND (f.schedule_id IS NULL OR f.schedule_id=s.id)
      AND f.promised_on IS NOT NULL AND f.deleted_at IS NULL ORDER BY f.followed_on DESC,f.created_at DESC LIMIT 1) AS promised_on
     FROM proc_order_schedules s
     JOIN proc_order_lines l ON l.id=s.order_line_id JOIN proc_orders o ON o.id=l.order_id
     JOIN mdm_catalog p ON p.id=o.vendor_id JOIN mdm_items i ON i.id=l.item_id
     WHERE s.company_id=? AND s.project_id=? AND s.deleted_at IS NULL AND l.deleted_at IS NULL AND o.deleted_at IS NULL
     AND o.type IN ('PO','OPENING') AND o.state IN ('APPROVED','ISSUED') AND s.state IN ('OPEN','PART') AND s.quantity_milli>s.received_milli+s.short_milli
     ORDER BY s.due_on,o.reference`,
  ).filter(
    (d) =>
      !g.storeId ||
      g.homes.get(d.item_id)?.has(g.storeId) ||
      !g.homes.has(d.item_id),
  );
// Transfers on the road, from or to this project.
export const moving = (g) =>
  g.s
    .all(
      `SELECT l.id AS line_id,l.item_id,l.to_item_id,l.unit,l.dispatched_milli-l.received_milli-l.damaged_milli AS milli,t.*,
       i.name AS item,a.name AS from_store,b.name AS to_store FROM inv_transfer_lines l JOIN inv_transfers t ON t.id=l.transfer_id
       JOIN mdm_items i ON i.id=l.item_id JOIN inv_stores a ON a.id=t.from_store_id JOIN inv_stores b ON b.id=t.to_store_id
       WHERE t.company_id=? AND (t.project_id=? OR t.to_project_id=?) AND t.state='DISPATCHED' AND t.deleted_at IS NULL AND l.deleted_at IS NULL
       ORDER BY t.reference,l.position`,
      g.s.c,
      g.projectId,
      g.projectId,
    )
    .filter(
      (t) =>
        t.milli > 0 &&
        (!g.storeId || [t.from_store_id, t.to_store_id].includes(g.storeId)),
    );
// The levels in force, with the stock of today.
export const levels = (g) =>
  read(
    g,
    `SELECT l.*,i.name AS item,coalesce(p.stock_unit,p.unit) AS unit,s.name AS store,coalesce(k.quantity_milli,0) AS stock_milli
     FROM inv_reorder_levels l JOIN mdm_items i ON i.id=l.item_id JOIN mdm_item_profiles p ON p.id=i.id JOIN inv_stores s ON s.id=l.store_id
     LEFT JOIN inv_stock k ON k.store_id=l.store_id AND k.item_id=l.item_id AND k.deleted_at IS NULL
     WHERE l.company_id=? AND l.project_id=? AND l.state='APPROVED' AND l.deleted_at IS NULL ORDER BY s.code,i.name`,
  ).filter((r) => !g.storeId || r.store_id === g.storeId);
// Levels a person has proposed and the Project Manager has not decided yet.
export const proposals = (g) =>
  read(
    g,
    `SELECT * FROM inv_reorder_levels WHERE company_id=? AND project_id=? AND state IN ('SUBMITTED','RETURNED') AND deleted_at IS NULL`,
  ).map((r) => ({ ...r, label: reorderStates[r.state] }));
