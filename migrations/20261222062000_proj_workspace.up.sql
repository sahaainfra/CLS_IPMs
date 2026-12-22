INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
 SELECT 'ff.proj.p1004:' || scope || ':' || target,'ff.proj.p1004',scope,target,enabled,'20261222062000_proj_workspace','2026-12-22','migration','2026-12-22','migration'
 FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
 WHERE true ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET id='/proj/home',label='Projects home',permission='proj.project.view',flag='ff.proj.p1004' WHERE id='/projects';
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/proj/projects','Projects',3,'Project Portfolio','proj.project.view','folder','ff.proj.p1004',1,9,'2026-12-22','2026-12-22','migration','migration'),
('/proj/project','Projects',3,'Project','proj.project.view','folder','ff.proj.p1004',0,10,'2026-12-22','2026-12-22','migration','migration'),
('/proj/wizard','Projects',3,'Project Setup Wizard','proj.project.view','folder','ff.proj.p1004',1,11,'2026-12-22','2026-12-22','migration','migration'),
('/proj/from-award','Projects',3,'Project from Award','proj.project.view','folder','ff.proj.p1004',1,12,'2026-12-22','2026-12-22','migration','migration'),
('/proj/baseline-packs','Projects',3,'Commercial Baseline','proj.baseline_pack.view','folder','ff.proj.p1004',1,13,'2026-12-22','2026-12-22','migration','migration'),
('/proj/baseline-pack','Projects',3,'Commercial Baseline Pack','proj.baseline_pack.view','folder','ff.proj.p1004',0,14,'2026-12-22','2026-12-22','migration','migration'),
('/proj/baseline-compare','Projects',3,'Baseline vs Current','proj.baseline_pack.view','folder','ff.proj.p1004',1,15,'2026-12-22','2026-12-22','migration','migration'),
('/proj/wbs','Projects',3,'WBS Editor','proj.wbs.view','folder','ff.proj.p1004',1,16,'2026-12-22','2026-12-22','migration','migration'),
('/proj/locations','Projects',3,'Location Breakdown','proj.wbs.view','folder','ff.proj.p1004',1,17,'2026-12-22','2026-12-22','migration','migration'),
('/proj/work-packages','Projects',3,'Work Packages','proj.wbs.view','folder','ff.proj.p1004',1,18,'2026-12-22','2026-12-22','migration','migration'),
('/proj/work-package','Projects',3,'Work Package','proj.wbs.view','folder','ff.proj.p1004',0,19,'2026-12-22','2026-12-22','migration','migration'),
('/proj/versions','Projects',3,'BOQ Versions','proj.version.view','folder','ff.proj.p1004',1,20,'2026-12-22','2026-12-22','migration','migration'),
('/proj/milestones','Projects',3,'Milestones','proj.project.view','folder','ff.proj.p1004',1,21,'2026-12-22','2026-12-22','migration','migration'),
('/proj/risk-dashboard','Projects',3,'Risk Dashboard','proj.project.view','folder','ff.proj.p1004',1,22,'2026-12-22','2026-12-22','migration','migration'),
('/proj/changes','Projects',3,'Change requests','proj.project.view','folder','ff.proj.p1004',0,23,'2026-12-22','2026-12-22','migration','migration') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS proj_progress (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 as_of TEXT NOT NULL, planned INTEGER NOT NULL, billed INTEGER NOT NULL, weight_milli INTEGER NOT NULL CHECK(weight_milli>0),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id)
);
CREATE INDEX IF NOT EXISTS proj_progress_company_id_idx ON proj_progress(company_id);
CREATE INDEX IF NOT EXISTS proj_progress_project_id_idx ON proj_progress(project_id);
CREATE TABLE IF NOT EXISTS proj_wbs_details (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 wbs_id TEXT NOT NULL REFERENCES proj_wbs(id),parent_id TEXT REFERENCES proj_wbs(id), drawing TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id,wbs_id)
);
CREATE INDEX IF NOT EXISTS proj_wbs_details_company_id_idx ON proj_wbs_details(company_id);
CREATE INDEX IF NOT EXISTS proj_wbs_details_project_id_idx ON proj_wbs_details(project_id);
CREATE INDEX IF NOT EXISTS proj_wbs_details_wbs_id_idx ON proj_wbs_details(wbs_id);
CREATE INDEX IF NOT EXISTS proj_wbs_details_parent_id_idx ON proj_wbs_details(parent_id);
CREATE TABLE IF NOT EXISTS proj_records (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 kind TEXT NOT NULL, reference TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL, owner_id TEXT NOT NULL REFERENCES iam_users(id),
 state TEXT NOT NULL, due_on TEXT NOT NULL, stage INTEGER NOT NULL, category TEXT NOT NULL, progress_state TEXT NOT NULL, featured INTEGER NOT NULL,
 source_id TEXT REFERENCES proj_records(id),wbs_id TEXT REFERENCES proj_wbs(id),site_id TEXT REFERENCES proj_sites(id),
 amount_paise INTEGER, quantity_milli INTEGER, unit TEXT, setup TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id,reference)
);
CREATE INDEX IF NOT EXISTS proj_records_company_id_idx ON proj_records(company_id);
CREATE INDEX IF NOT EXISTS proj_records_project_id_idx ON proj_records(project_id);
CREATE INDEX IF NOT EXISTS proj_records_owner_id_idx ON proj_records(owner_id);
CREATE INDEX IF NOT EXISTS proj_records_source_id_idx ON proj_records(source_id);
CREATE INDEX IF NOT EXISTS proj_records_wbs_id_idx ON proj_records(wbs_id);
CREATE INDEX IF NOT EXISTS proj_records_site_id_idx ON proj_records(site_id);
CREATE TABLE IF NOT EXISTS proj_boq_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 record_id TEXT NOT NULL REFERENCES proj_records(id), wbs_id TEXT NOT NULL REFERENCES proj_wbs(id), quantity_milli INTEGER NOT NULL, rate_paise INTEGER NOT NULL, unit TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id,record_id,wbs_id)
);
CREATE INDEX IF NOT EXISTS proj_boq_lines_company_id_idx ON proj_boq_lines(company_id);
CREATE INDEX IF NOT EXISTS proj_boq_lines_project_id_idx ON proj_boq_lines(project_id);
CREATE INDEX IF NOT EXISTS proj_boq_lines_record_id_idx ON proj_boq_lines(record_id);
CREATE INDEX IF NOT EXISTS proj_boq_lines_wbs_id_idx ON proj_boq_lines(wbs_id);
