CREATE TABLE IF NOT EXISTS proj_boq_locations (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 line_id TEXT NOT NULL REFERENCES proj_boq_lines(id), site_id TEXT NOT NULL REFERENCES proj_sites(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id,line_id)
);
CREATE INDEX IF NOT EXISTS proj_boq_locations_company_id_idx ON proj_boq_locations(company_id);
CREATE INDEX IF NOT EXISTS proj_boq_locations_project_id_idx ON proj_boq_locations(project_id);
CREATE INDEX IF NOT EXISTS proj_boq_locations_line_id_idx ON proj_boq_locations(line_id);
CREATE INDEX IF NOT EXISTS proj_boq_locations_site_id_idx ON proj_boq_locations(site_id);
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
 SELECT 'ff.proj.boq:' || scope || ':' || target,'ff.proj.boq',scope,target,enabled,'20261222073200_proj_coordination','2026-12-22','migration','2026-12-22','migration'
 FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
 WHERE true ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
 SELECT 'ff.proj.coordination:' || scope || ':' || target,'ff.proj.coordination',scope,target,enabled,'20261222073200_proj_coordination','2026-12-22','migration','2026-12-22','migration'
 FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
 WHERE true ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/proj/version','Projects',3,'BOQ','proj.version.view','folder','ff.proj.p1004',0,24,'2026-12-22','2026-12-22','migration','migration'),
('/proj/boq-import','Projects',3,'Import BOQ','proj.version.view','folder','ff.proj.boq',1,25,'2026-12-22','2026-12-22','migration','migration'),
('/proj/boq-mapping','Projects',3,'WBS and Location Mapping','proj.version.view','folder','ff.proj.boq',1,26,'2026-12-22','2026-12-22','migration','migration'),
('/proj/boq-reports','Projects',3,'BOQ Reports','proj.version.view','folder','ff.proj.boq',1,27,'2026-12-22','2026-12-22','migration','migration'),
('/proj/team','Projects',3,'Project Team','proj.project.view','folder','ff.proj.coordination',1,28,'2026-12-22','2026-12-22','migration','migration'),
('/proj/stakeholders','Projects',3,'Stakeholders','proj.project.view','folder','ff.proj.coordination',1,29,'2026-12-22','2026-12-22','migration','migration'),
('/proj/meetings','Projects',3,'Meetings','proj.project.view','folder','ff.proj.coordination',1,30,'2026-12-22','2026-12-22','migration','migration'),
('/proj/meeting','Projects',3,'Meeting','proj.project.view','folder','ff.proj.coordination',0,31,'2026-12-22','2026-12-22','migration','migration'),
('/proj/action-tracker','Projects',3,'Action Item Tracker','proj.project.view','folder','ff.proj.coordination',1,32,'2026-12-22','2026-12-22','migration','migration'),
('/proj/risks','Projects',3,'Risk and Opportunity Register','proj.project.view','folder','ff.proj.p1004',1,34,'2026-12-22','2026-12-22','migration','migration'),
('/proj/risk','Projects',3,'Risk','proj.project.view','folder','ff.proj.p1004',0,35,'2026-12-22','2026-12-22','migration','migration') ON CONFLICT DO NOTHING;
