ALTER TABLE proc_order_lines DROP COLUMN gate_words;
ALTER TABLE proc_order_lines DROP COLUMN gate_result;
ALTER TABLE proc_orders DROP COLUMN approved_paise;
ALTER TABLE proc_orders DROP COLUMN approved_on;
UPDATE ui_navigation_entries SET id='/procurement',label='Procurement',permission='proc.request.create',flag='ff.ui.p0307',icon='folder',
 updated_at='2026-12-19',updated_by='migration' WHERE id='/proc';
