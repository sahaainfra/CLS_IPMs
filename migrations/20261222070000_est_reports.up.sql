INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
VALUES('/est/reports','Estimation',9,'Estimate reports','est.estimate.view','folder','ff.est.p0901',1,32,'2026-12-22','2026-12-22','migration','migration') ON CONFLICT DO NOTHING;
-- Provisional until Step 24. Project analysis reviews use the PM role.
INSERT INTO core_signoff_chains(id,report_key,generated_by_role,approved_by_role,authorised_by_role,created_at,created_by,updated_at,updated_by)
VALUES ('default-estimate','estimate','EST','COMMGR','DIR','2026-12-22','migration','2026-12-22','migration'),
('default-rates','rates','EST','COMMGR','DIR','2026-12-22','migration','2026-12-22','migration')
ON CONFLICT DO NOTHING;
