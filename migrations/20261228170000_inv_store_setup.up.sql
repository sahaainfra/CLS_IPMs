-- ERP-072A: the page where a Storekeeper sets up stores and bins.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/inv/stores','Stores',14,'Stores and bins','inv.home.view','folder','ff.inv.p1601',1,39,'2026-12-28','2026-12-28','migration','migration')
ON CONFLICT DO NOTHING;
