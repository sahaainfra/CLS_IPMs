-- The Procurement placeholder in the menu becomes the module's own home.
UPDATE ui_navigation_entries SET id='/proc',label='Procurement',permission='proc.home.view',flag='ff.proc.p1501',icon='folder',
 updated_at='2026-12-24',updated_by='migration' WHERE id='/procurement';
-- The day an order was approved first, and its value in force without GST.
ALTER TABLE proc_orders ADD COLUMN approved_on TEXT;
ALTER TABLE proc_orders ADD COLUMN approved_paise INTEGER NOT NULL DEFAULT 0 CHECK(approved_paise>=0);
-- The answer of the budget gate for a line, as on a plan and an indent.
ALTER TABLE proc_order_lines ADD COLUMN gate_result TEXT;
ALTER TABLE proc_order_lines ADD COLUMN gate_words TEXT;
