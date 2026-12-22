INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
 SELECT 'ff.proj.field:' || scope || ':' || target,'ff.proj.field',scope,target,enabled,'20261222100500_proj_contracts','2026-12-22','migration','2026-12-22','migration'
 FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
 WHERE true ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
 SELECT 'ff.proj.p1001:' || scope || ':' || target,'ff.proj.p1001',scope,target,enabled,'20261222100500_proj_contracts','2026-12-22','migration','2026-12-22','migration'
 FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
 WHERE true ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET permission='proj.project.create',flag='ff.proj.p1001' WHERE id='/proj/wizard';
UPDATE ui_navigation_entries SET flag='ff.proj.p1001' WHERE id='/proj/project';
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/proj/issues','Projects',3,'Issue Log','proj.project.view','folder','ff.proj.field',1,36,'2026-12-22','2026-12-22','migration','migration'),
('/proj/issue','Projects',3,'Issue','proj.project.view','folder','ff.proj.field',0,37,'2026-12-22','2026-12-22','migration','migration'),
('/proj/map','Projects',3,'Project Map','proj.project.view','folder','ff.proj.field',1,38,'2026-12-22','2026-12-22','migration','migration'),
('/proj/strip-chart','Projects',3,'Chainage Progress Strip Chart','proj.project.view','folder','ff.proj.field',1,39,'2026-12-22','2026-12-22','migration','migration'),
('/proj/gis-config','Projects',3,'Layers and Overlays','proj.project.view','folder','ff.proj.field',1,40,'2026-12-22','2026-12-22','migration','migration'),
('/proj/project-360','Projects',3,'Project 360','proj.project.view','folder','ff.proj.field',1,41,'2026-12-22','2026-12-22','migration','migration'),
('/proj/portfolio','Projects',3,'Portfolio Overview','proj.project.view','folder','ff.proj.field',1,42,'2026-12-22','2026-12-22','migration','migration') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS proj_contracts (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 tender_id TEXT, project_type TEXT, sector TEXT, branch TEXT, contract_type TEXT, client_code TEXT, consultant TEXT, funding TEXT, contract_no TEXT,
 original_paise INTEGER, revised_completion TEXT, loa_no TEXT, loa_date TEXT, agreement_date TEXT, start_rule TEXT, start_days INTEGER, start_note TEXT,
 dlp_months INTEGER, ld_summary TEXT, ld_bp INTEGER, ld_cap_bp INTEGER, guarantee_bp INTEGER, guarantee_form TEXT, guarantee_valid_to TEXT,
 advance_bp INTEGER, advance_interest TEXT, recovery_band TEXT, retention_bp INTEGER, retention_limit_bp INTEGER, retention_release TEXT,
 bill_cycle TEXT, payment_days INTEGER, price_basis TEXT, gst_bp INTEGER, deviation_bp INTEGER, quantity_variation TEXT,
 support_bp INTEGER, annuity_years INTEGER, maintenance TEXT, fee_bp INTEGER, manager TEXT, director TEXT, settings TEXT,
 approval TEXT NOT NULL, lifecycle TEXT NOT NULL, terms TEXT, consultant_fence INTEGER,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id)
);
CREATE INDEX IF NOT EXISTS proj_contracts_company_id_idx ON proj_contracts(company_id);
CREATE INDEX IF NOT EXISTS proj_contracts_project_id_idx ON proj_contracts(project_id);
CREATE INDEX IF NOT EXISTS proj_contracts_tender_id_idx ON proj_contracts(tender_id);
CREATE TABLE IF NOT EXISTS proj_milestones (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 record_id TEXT NOT NULL REFERENCES proj_records(id), actual TEXT, contractual INTEGER NOT NULL, payment_linked INTEGER NOT NULL, basis TEXT, target TEXT,
 months_milli INTEGER, days INTEGER, planned_paise INTEGER, planned_bp INTEGER, withheld_bp INTEGER, withheld_paise INTEGER, release_rule TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id,record_id)
);
CREATE INDEX IF NOT EXISTS proj_milestones_company_id_idx ON proj_milestones(company_id);
CREATE INDEX IF NOT EXISTS proj_milestones_project_id_idx ON proj_milestones(project_id);
CREATE INDEX IF NOT EXISTS proj_milestones_record_id_idx ON proj_milestones(record_id);
CREATE TABLE IF NOT EXISTS proj_defects (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 part TEXT NOT NULL, months INTEGER NOT NULL, starts_from TEXT NOT NULL, handover TEXT, release_text TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id,part)
);
CREATE INDEX IF NOT EXISTS proj_defects_company_id_idx ON proj_defects(company_id);
CREATE INDEX IF NOT EXISTS proj_defects_project_id_idx ON proj_defects(project_id);
CREATE TABLE IF NOT EXISTS proj_guarantees (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 number TEXT NOT NULL, bank TEXT, amount_paise INTEGER NOT NULL, valid_to TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id,number)
);
CREATE INDEX IF NOT EXISTS proj_guarantees_company_id_idx ON proj_guarantees(company_id);
CREATE INDEX IF NOT EXISTS proj_guarantees_project_id_idx ON proj_guarantees(project_id);
CREATE TABLE IF NOT EXISTS proj_payment_parts (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 name TEXT NOT NULL, amount_paise INTEGER NOT NULL, basis TEXT NOT NULL, template TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id,name)
);
CREATE INDEX IF NOT EXISTS proj_payment_parts_company_id_idx ON proj_payment_parts(company_id);
CREATE INDEX IF NOT EXISTS proj_payment_parts_project_id_idx ON proj_payment_parts(project_id);
CREATE TABLE IF NOT EXISTS proj_payment_stages (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 part TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL, weight_bp INTEGER NOT NULL, wbs TEXT, proof TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id,part,code)
);
CREATE INDEX IF NOT EXISTS proj_payment_stages_company_id_idx ON proj_payment_stages(company_id);
CREATE INDEX IF NOT EXISTS proj_payment_stages_project_id_idx ON proj_payment_stages(project_id);
CREATE TABLE IF NOT EXISTS proj_geofences (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 site_id TEXT NOT NULL REFERENCES proj_sites(id), lat_micro INTEGER, lng_micro INTEGER, radius_m INTEGER,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id,site_id)
);
CREATE INDEX IF NOT EXISTS proj_geofences_company_id_idx ON proj_geofences(company_id);
CREATE INDEX IF NOT EXISTS proj_geofences_project_id_idx ON proj_geofences(project_id);
CREATE INDEX IF NOT EXISTS proj_geofences_site_id_idx ON proj_geofences(site_id);
CREATE TABLE IF NOT EXISTS proj_contract_versions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 record_id TEXT NOT NULL REFERENCES proj_records(id), vtype TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id,record_id)
);
CREATE INDEX IF NOT EXISTS proj_contract_versions_company_id_idx ON proj_contract_versions(company_id);
CREATE INDEX IF NOT EXISTS proj_contract_versions_project_id_idx ON proj_contract_versions(project_id);
CREATE INDEX IF NOT EXISTS proj_contract_versions_record_id_idx ON proj_contract_versions(record_id);
CREATE TABLE IF NOT EXISTS proj_clauses (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 pack_id TEXT NOT NULL REFERENCES proj_records(id), title TEXT NOT NULL, ref TEXT, summary TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id,pack_id,title)
);
CREATE INDEX IF NOT EXISTS proj_clauses_company_id_idx ON proj_clauses(company_id);
CREATE INDEX IF NOT EXISTS proj_clauses_project_id_idx ON proj_clauses(project_id);
CREATE INDEX IF NOT EXISTS proj_clauses_pack_id_idx ON proj_clauses(pack_id);
CREATE TABLE IF NOT EXISTS proj_amendments (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 ordinal INTEGER NOT NULL, number TEXT NOT NULL, kind TEXT NOT NULL, reason TEXT NOT NULL, before_data TEXT NOT NULL, after_data TEXT NOT NULL, status TEXT NOT NULL, approved_by TEXT, approved_on TEXT, checklist TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id,number)
);
CREATE INDEX IF NOT EXISTS proj_amendments_company_id_idx ON proj_amendments(company_id);
CREATE INDEX IF NOT EXISTS proj_amendments_project_id_idx ON proj_amendments(project_id);
CREATE TABLE IF NOT EXISTS proj_eot (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 number TEXT NOT NULL, amendment_id TEXT NOT NULL REFERENCES proj_amendments(id), asked_days INTEGER NOT NULL, reason TEXT NOT NULL, cause TEXT, asked_on TEXT NOT NULL, granted_days INTEGER, granted_on TEXT, new_completion TEXT NOT NULL, status TEXT NOT NULL, files TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id,number)
);
CREATE INDEX IF NOT EXISTS proj_eot_company_id_idx ON proj_eot(company_id);
CREATE INDEX IF NOT EXISTS proj_eot_project_id_idx ON proj_eot(project_id);
CREATE INDEX IF NOT EXISTS proj_eot_amendment_id_idx ON proj_eot(amendment_id);
