// Puts the demo indents, their requests and what they committed aside, for a test that needs
// the purchase plans and the budget as they were before any indent.
export function asideIndents(db) {
  db.exec(`UPDATE proc_indents SET deleted_at='2026-12-18' WHERE deleted_at IS NULL;
    UPDATE proc_indent_lines SET deleted_at='2026-12-18' WHERE deleted_at IS NULL;
    UPDATE proc_rfqs SET deleted_at='2026-12-18' WHERE deleted_at IS NULL;
    UPDATE proc_comparisons SET deleted_at='2026-12-18' WHERE deleted_at IS NULL;
    DELETE FROM bud_cost_entries WHERE doc_no LIKE 'MR-%';
    UPDATE proc_purchase_plan_lines SET indent_id=NULL;`);
}
