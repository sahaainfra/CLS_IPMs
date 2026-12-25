DELETE FROM ui_navigation_entries WHERE id='/proc/orders';
DROP TABLE proc_term_templates;
DROP INDEX proc_order_lines_comparison_line_id_idx;
ALTER TABLE proc_order_lines DROP COLUMN comparison_line_id;
ALTER TABLE proc_order_lines DROP COLUMN freight_paise;
ALTER TABLE proc_orders DROP COLUMN issued_on;
ALTER TABLE proc_orders DROP COLUMN terms;
ALTER TABLE proc_orders DROP COLUMN reason;
