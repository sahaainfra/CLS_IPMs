-- The page of the site requisitions. Their tables came with inv_core.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/inv/requisitions','Stores',14,'Requisitions','inv.home.view','folder','ff.inv.p1603',1,23,'2026-12-25','2026-12-25','migration','migration')
ON CONFLICT DO NOTHING;
