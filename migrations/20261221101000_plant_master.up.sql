ALTER TABLE plant_machines ADD COLUMN fleet_no TEXT;
ALTER TABLE plant_machines ADD COLUMN road_vehicle INTEGER;
ALTER TABLE plant_machines ADD COLUMN lifting INTEGER;
ALTER TABLE plant_profiles ADD COLUMN chassis TEXT;
ALTER TABLE plant_profiles ADD COLUMN engine TEXT;
ALTER TABLE plant_profiles ADD COLUMN registration TEXT;
ALTER TABLE plant_profiles ADD COLUMN capacity TEXT;
UPDATE plant_machines SET fleet_no=site_tag;
CREATE UNIQUE INDEX IF NOT EXISTS plant_fleet_no ON plant_machines(company_id,project_id,fleet_no);
CREATE TABLE IF NOT EXISTS plant_paper_rules(id TEXT PRIMARY KEY,
 company_id TEXT REFERENCES core_companies(id),created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 machine_type TEXT NOT NULL,paper_type TEXT NOT NULL REFERENCES plant_paper_types(id),required INTEGER NOT NULL,renew_days INTEGER NOT NULL, UNIQUE(machine_type,paper_type));
CREATE INDEX IF NOT EXISTS plant_paper_rules_company_id ON plant_paper_rules(company_id);
CREATE INDEX IF NOT EXISTS plant_paper_rules_paper_type ON plant_paper_rules(paper_type);
CREATE TABLE IF NOT EXISTS plant_master_details(id TEXT PRIMARY KEY REFERENCES plant_entries(id),
 company_id TEXT NOT NULL REFERENCES core_companies(id),created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 class_id TEXT NOT NULL REFERENCES mdm_items(id), profile TEXT NOT NULL, papers TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS plant_master_details_company_id ON plant_master_details(company_id);
CREATE INDEX IF NOT EXISTS plant_master_details_class_id ON plant_master_details(class_id);
CREATE TABLE IF NOT EXISTS plant_pm_plans(id TEXT PRIMARY KEY REFERENCES plant_actions(id),
 company_id TEXT NOT NULL REFERENCES core_companies(id),created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 class_id TEXT REFERENCES mdm_items(id), unit TEXT NOT NULL CHECK(unit IN ('HOUR','KM','DAY')), interval_count INTEGER NOT NULL CHECK(interval_count>0), warning INTEGER NOT NULL, last_milli INTEGER, last_day TEXT, critical INTEGER NOT NULL, checklist TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS plant_pm_plans_company_id ON plant_pm_plans(company_id);
CREATE INDEX IF NOT EXISTS plant_pm_plans_class_id ON plant_pm_plans(class_id);
INSERT OR IGNORE INTO plant_paper_rules(id,created_at,created_by,updated_at,updated_by,machine_type,paper_type,required,renew_days)
SELECT t.code||'-'||p.id,'2026-12-21','migration','2026-12-21','migration',t.code,p.id,
CASE WHEN p.id IN ('RC','FITNESS','PUC','ROAD_PERMIT') THEN CASE WHEN t.code IN ('TIP','TMX','WTK','CPM') THEN 1 ELSE 0 END
 WHEN p.id IN ('LOAD_TEST','THIRD_PARTY_INSPECTION') THEN CASE WHEN t.code='CRN' THEN 1 ELSE 0 END ELSE 1 END,
CASE WHEN p.id='PURCHASE_INVOICE' THEN 0 ELSE 30 END
FROM (SELECT 'EXC' AS code UNION ALL SELECT 'BHL' UNION ALL SELECT 'CRN' UNION ALL SELECT 'TIP' UNION ALL SELECT 'TMX' UNION ALL SELECT 'ROL' UNION ALL SELECT 'GRD' UNION ALL SELECT 'BPL' UNION ALL SELECT 'DGS' UNION ALL SELECT 'WTK' UNION ALL SELECT 'CPM' UNION ALL SELECT 'MCH') t
CROSS JOIN plant_paper_types p WHERE p.id<>'OTHER';

UPDATE ui_navigation_entries SET label='Machine Master' WHERE id='/plant/equipment' AND label='Equipment Register';

UPDATE ui_navigation_entries SET label='New machine' WHERE id='/plant/equipment/new' AND label='New Equipment';
