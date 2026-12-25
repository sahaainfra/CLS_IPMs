-- What the budget said about the order that will follow. The statement commits no money.
ALTER TABLE proc_comparison_lines ADD COLUMN gate_result TEXT;
ALTER TABLE proc_comparison_lines ADD COLUMN gate_words TEXT;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/proc/comparisons','Procurement',13,'Comparative statements','proc.cs.view','folder','ff.proc.p1503',1,25,'2026-12-25','2026-12-25','migration','migration')
ON CONFLICT DO NOTHING;
