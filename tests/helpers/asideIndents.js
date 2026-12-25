// Puts the demo indents, their requests, their orders and what they committed aside, for a test that needs
// the purchase plans and the budget as they were before any indent.
export function asideIndents(db) {
  db.exec(`UPDATE proc_indents SET deleted_at='2026-12-18' WHERE deleted_at IS NULL;
    UPDATE proc_indent_lines SET deleted_at='2026-12-18' WHERE deleted_at IS NULL;
    UPDATE proc_rfqs SET deleted_at='2026-12-18' WHERE deleted_at IS NULL;
    UPDATE proc_comparisons SET deleted_at='2026-12-18' WHERE deleted_at IS NULL;
    UPDATE proc_order_schedules SET deleted_at='2026-12-18' WHERE order_line_id IN (SELECT l.id FROM proc_order_lines l JOIN proc_orders o ON o.id=l.order_id WHERE o.type<>'OPENING');
    UPDATE proc_order_lines SET deleted_at='2026-12-18' WHERE order_id IN (SELECT id FROM proc_orders WHERE type<>'OPENING');
    UPDATE proc_orders SET deleted_at='2026-12-18' WHERE type<>'OPENING';
    DELETE FROM bud_cost_entries WHERE doc_no LIKE 'MR-%' OR doc_no LIKE 'PO-%' OR doc_no LIKE 'GRN-%';
    UPDATE proc_purchase_plan_lines SET indent_id=NULL,order_id=NULL;`);
}
