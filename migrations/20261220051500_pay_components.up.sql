-- One immutable definition per workflow record. core_revisions.entity_key
-- points to the first definition and remains stable across revisions.
CREATE TABLE IF NOT EXISTS pay_components (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL, project_id TEXT NOT NULL,
 code TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL CHECK(type IN ('earning','deduction','employer contribution')),
 taxable INTEGER NOT NULL CHECK(taxable IN (0,1)), pf_wage INTEGER NOT NULL CHECK(pf_wage IN (0,1)),
 esi_wage INTEGER NOT NULL CHECK(esi_wage IN (0,1)), pt INTEGER NOT NULL CHECK(pt IN (0,1)),
 calculation TEXT NOT NULL CHECK(calculation IN ('fixed','% of','formula','attendance-based')),
 sort_order INTEGER NOT NULL CHECK(sort_order>=0), effective_from TEXT NOT NULL, active INTEGER NOT NULL CHECK(active IN (0,1)),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS pay_component_scope ON pay_components(project_id,company_id,code,effective_from);
CREATE INDEX IF NOT EXISTS pay_component_company ON pay_components(company_id,project_id,code);
CREATE TABLE IF NOT EXISTS pay_run_components (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL,
 run_id TEXT NOT NULL REFERENCES pay_documents(id), component_record_id TEXT NOT NULL REFERENCES pay_components(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1, UNIQUE(run_id,component_record_id)
);
CREATE INDEX IF NOT EXISTS pay_component_usage ON pay_run_components(component_record_id);
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,created_by,updated_at,updated_by)
 VALUES('/admin/master-data/common/pay-components','Master Data',16,'Pay components','mdm.record.view','folder','ff.mdm.p16608',1,1,'2026-12-20','migration','2026-12-20','migration') ON CONFLICT(id) DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
VALUES('ff.mdm.p16608:default:*','ff.mdm.p16608','default','*',0,'20261220051500_pay_components','2026-12-20','migration','2026-12-20','migration') ON CONFLICT(flag,scope,target) DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
VALUES('ff.mdm.p16608:environment:development','ff.mdm.p16608','environment','development',1,'20261220051500_pay_components','2026-12-20','migration','2026-12-20','migration') ON CONFLICT(flag,scope,target) DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
VALUES('ff.mdm.p16608:environment:test','ff.mdm.p16608','environment','test',1,'20261220051500_pay_components','2026-12-20','migration','2026-12-20','migration') ON CONFLICT(flag,scope,target) DO NOTHING;
