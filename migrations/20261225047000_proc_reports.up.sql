-- The menu entry of the procurement reports.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/proc/reports','Procurement',13,'Procurement reports','proc.report.view','folder','ff.proc.p1505',1,29,'2026-12-25','2026-12-25','migration','migration')
ON CONFLICT DO NOTHING;
