-- Sign-off of the finance set-up reports, provisional until Step 24, and their menu row.
INSERT INTO core_signoff_chains(id,report_key,generated_by_role,approved_by_role,authorised_by_role,created_at,created_by,updated_at,updated_by) VALUES ('default-finmaster','finmaster','ACC','ACCMGR','CFO','2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/finance/setup-reports','Finance',11,'Finance set-up reports','fin.coa.view','folder','ff.mdm.p0605',1,24,'2026-12-24','2026-12-24','migration','migration')
ON CONFLICT DO NOTHING;
