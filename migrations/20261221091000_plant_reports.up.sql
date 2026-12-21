INSERT INTO core_signoff_chains(id,report_key,generated_by_role,approved_by_role,authorised_by_role,created_at,created_by,updated_at,updated_by)
VALUES ('default-plant','plant','PMSUP','PLANTMGR','DIR','2026-12-21','migration','2026-12-21','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
VALUES('/plant/reports','Plant',15,'Machinery reports','plant.register.view','folder','ff.plant.p1701',1,51,'2026-12-21','migration','2026-12-21','migration') ON CONFLICT DO NOTHING;
