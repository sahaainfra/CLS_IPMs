DELETE FROM ui_navigation_entries WHERE id='/proc/purchase-plans';
ALTER TABLE proc_purchase_plan_lines DROP COLUMN note;
ALTER TABLE proc_purchase_plan_lines DROP COLUMN category_code;
