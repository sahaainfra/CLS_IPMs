INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
VALUES('/rmc/reports','Batching Plant',16,'Plant reports','rmc.batch.view','folder','ff.rmc.p2002',1,36,'2026-12-22','2026-12-22','migration','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_signoff_chains(id,report_key,generated_by_role,approved_by_role,authorised_by_role,created_at,created_by,updated_at,updated_by)
 VALUES('default-bplant','bplant','BPIC','PLANTMGR','DIR','2026-12-22','migration','2026-12-22','migration') ON CONFLICT DO NOTHING;
