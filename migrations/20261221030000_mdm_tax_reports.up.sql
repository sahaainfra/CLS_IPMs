-- Keep revisioned definitions in mdm_catalog.details and mdm_changes.
-- Older categories without restrictions allow all item types.
CREATE TABLE IF NOT EXISTS mdm_label_settings (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL UNIQUE REFERENCES core_companies(id),
 setting_key TEXT NOT NULL DEFAULT 'mdm.label.size',width_mm INTEGER NOT NULL DEFAULT 50 CHECK(width_mm BETWEEN 40 AND 150),
 height_mm INTEGER NOT NULL DEFAULT 25 CHECK(height_mm BETWEEN 20 AND 100),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,
 deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS mdm_states (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),project_id TEXT NOT NULL,
 page TEXT NOT NULL CHECK(page='states'),code TEXT NOT NULL,name TEXT NOT NULL,details TEXT NOT NULL,
 effective_on TEXT NOT NULL DEFAULT '',source_id TEXT,source_version INTEGER,state TEXT NOT NULL DEFAULT 'DRAFT',
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,
 deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS mdm_state_scope ON mdm_states(project_id,company_id);
CREATE UNIQUE INDEX IF NOT EXISTS mdm_state_active ON mdm_states(company_id,project_id,code) WHERE state='APPROVED' AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS mdm_category_codes ON mdm_items(company_id,project_id,code);
CREATE INDEX IF NOT EXISTS mdm_change_dates ON mdm_changes(company_id,project_id,page,code,effective_on);
CREATE INDEX IF NOT EXISTS mdm_catalog_audit ON core_audit(company_id,entity,record_id,created_at);
CREATE TABLE IF NOT EXISTS mdm_tax_terms (
 id TEXT PRIMARY KEY REFERENCES mdm_changes(id),company_id TEXT NOT NULL REFERENCES core_companies(id),
 effective_to TEXT,cess_milli INTEGER NOT NULL DEFAULT 0 CHECK(cess_milli BETWEEN 0 AND 100000),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,
 deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS mdm_terms_company ON mdm_tax_terms(company_id);
-- Derive the split from the approved percentage, retaining half milli-percent precision.
CREATE VIEW IF NOT EXISTS mdm_gst_codes AS
 SELECT m.id,m.company_id,m.project_id,m.code,m.rate_milli,m.rate_milli*5 AS cgst_ten_thousandths,
 m.rate_milli*5 AS sgst_ten_thousandths,m.rate_milli AS igst_milli,COALESCE(t.cess_milli,0) AS cess_milli,
 m.effective_on AS effective_from,t.effective_to
 FROM mdm_changes m LEFT JOIN mdm_tax_terms t ON t.id=m.id AND t.company_id=m.company_id AND t.deleted_at IS NULL
 WHERE m.page='gst-rates' AND m.state='APPROVED' AND m.deleted_at IS NULL;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
SELECT 'ff.mdm.p0602:'||scope||':'||target,'ff.mdm.p0602',scope,target,enabled,'20261221030000_mdm_tax_reports','2026-12-21','migration','2026-12-21','migration'
FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
WHERE true ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET flag='ff.mdm.p0602' WHERE id IN ('/admin/master-data/common/gst-rates','/admin/master-data/common/hsn-sac') AND flag='ff.mdm.p0603';
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/admin/items/reports','Masters',17,'Item Master reports','mdm.record.view','folder','ff.mdm.p0603',1,16,'2026-12-21','2026-12-21','migration','migration'),
('/admin/master-data/common/states','Masters',17,'States and places of supply','mdm.record.view','folder','ff.mdm.p0602',1,17,'2026-12-21','2026-12-21','migration','migration') ON CONFLICT DO NOTHING;
