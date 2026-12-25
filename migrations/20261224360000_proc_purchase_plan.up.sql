-- The item category gives the lead days of a line that has no days of its own.
ALTER TABLE proc_purchase_plan_lines ADD COLUMN category_code TEXT;
ALTER TABLE proc_purchase_plan_lines ADD COLUMN note TEXT;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/proc/purchase-plans','Procurement',13,'Purchase plan','proc.plan.view','folder','ff.proc.p1502',1,21,'2026-12-24','2026-12-24','migration','migration')
ON CONFLICT DO NOTHING;
