// Puts the demo goods receipts aside, for a test that needs the orders and the
// budget as they were before any load came.
export function asideReceipts(db) {
  db.exec(`UPDATE proc_order_schedules SET received_milli=0,short_milli=0,state='OPEN' WHERE id IN (SELECT schedule_id FROM inv_grn_lines);
    UPDATE proc_order_lines SET received_milli=0 WHERE id IN (SELECT order_line_id FROM inv_grn_lines);
    UPDATE inv_grn_lines SET deleted_at='2026-12-18' WHERE deleted_at IS NULL;
    UPDATE inv_grns SET deleted_at='2026-12-18' WHERE deleted_at IS NULL;
    DELETE FROM bud_cost_entries WHERE doc_no LIKE 'GRN-%';
    DELETE FROM proc_order_movements WHERE kind='RECEIPT';`);
}
