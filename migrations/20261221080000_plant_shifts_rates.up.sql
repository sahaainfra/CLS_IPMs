INSERT INTO iam_roles(id,designation,scope,created_at,created_by,updated_at,updated_by) VALUES
('FOREMAN','Foreman','standard','2026-12-21','migration','2026-12-21','migration'),
('PLANTOP','Machine Operator','standard','2026-12-21','migration','2026-12-21','migration') ON CONFLICT DO NOTHING;
INSERT INTO wf_definitions(id,created_at,updated_at,created_by,updated_by,chain,revision,active,steps)
VALUES('PLANT_LOG:1','2026-12-21','2026-12-21','migration','migration','PLANT_LOG',1,1,'[{"code": "FOREMAN", "role": "FOREMAN", "label": "Foreman verifies"}, {"code": "PMSUP", "role": "PMSUP", "label": "PMV in-charge certifies"}]') ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET permission='plant.log.approve' WHERE id='/plant/log-verification';
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/plant/machine-rates','Plant',15,'Machine rates','plant.fleet.costs','folder','ff.plant.p1707',1,50,'2026-12-21','2026-12-21','migration','migration'),
('/admin/approval-matrix','Administration',18,'Approval Matrix','workflow.definition.manage','folder','ff.workflow.protocol',1,60,'2026-12-21','2026-12-21','migration','migration') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS plant_machine_units (
 id TEXT PRIMARY KEY REFERENCES plant_machines(id), company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 meter TEXT NOT NULL CHECK(meter IN ('HOUR','KM')), idle_limit_milli INTEGER CHECK(idle_limit_milli>0),
 class_item_id TEXT REFERENCES mdm_items(id)
);
CREATE INDEX IF NOT EXISTS plant_machine_units_company ON plant_machine_units(company_id);
CREATE INDEX IF NOT EXISTS plant_machine_units_class_item_id ON plant_machine_units(class_item_id,company_id);
CREATE TABLE IF NOT EXISTS plant_shift_details (
 id TEXT PRIMARY KEY REFERENCES plant_entries(id), company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 operator TEXT NOT NULL, working_milli INTEGER NOT NULL CHECK(working_milli>=0),
 idle_milli INTEGER NOT NULL CHECK(idle_milli>=0), idle_reason TEXT, breakdown_milli INTEGER NOT NULL CHECK(breakdown_milli>=0),
 diesel_milli INTEGER NOT NULL CHECK(diesel_milli>=0), idle_diesel_milli INTEGER NOT NULL CHECK(idle_diesel_milli BETWEEN 0 AND diesel_milli), slip TEXT
);
CREATE INDEX IF NOT EXISTS plant_shift_details_company ON plant_shift_details(company_id);
CREATE TABLE IF NOT EXISTS plant_meter_photos (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 entry_id TEXT NOT NULL REFERENCES plant_entries(id), position TEXT NOT NULL CHECK(position IN ('opening','closing','dip')),
 file_id TEXT NOT NULL UNIQUE REFERENCES core_files(id), UNIQUE(company_id,entry_id,position)
);
CREATE INDEX IF NOT EXISTS plant_meter_photos_company ON plant_meter_photos(company_id);
CREATE INDEX IF NOT EXISTS plant_meter_photos_entry_id ON plant_meter_photos(entry_id,company_id);
CREATE TABLE IF NOT EXISTS plant_fuel_receipts (
 id TEXT PRIMARY KEY REFERENCES plant_entries(id), company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 slip TEXT NOT NULL, line INTEGER NOT NULL CHECK(line>0), store_issue_line_id TEXT, store_milli INTEGER CHECK(store_milli>0),
 store_certified_by TEXT, store_certified_at TEXT, UNIQUE(company_id,store_issue_line_id)
);
CREATE INDEX IF NOT EXISTS plant_fuel_receipts_company ON plant_fuel_receipts(company_id);
CREATE TABLE IF NOT EXISTS plant_fuel_reviews (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 machine_id TEXT NOT NULL REFERENCES plant_machines(id), start_on TEXT NOT NULL, end_on TEXT NOT NULL,
 explanation TEXT NOT NULL, confirmed_by TEXT,confirmed_at TEXT, UNIQUE(company_id,machine_id,start_on,end_on)
);
CREATE INDEX IF NOT EXISTS plant_fuel_reviews_company ON plant_fuel_reviews(company_id);
CREATE INDEX IF NOT EXISTS plant_fuel_reviews_machine_id ON plant_fuel_reviews(machine_id,company_id);
CREATE TABLE IF NOT EXISTS plant_rate_settings (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 available_hours_per_day INTEGER NOT NULL DEFAULT 8 CHECK(available_hours_per_day BETWEEN 1 AND 24),
 working_days INTEGER NOT NULL DEFAULT 26 CHECK(working_days BETWEEN 1 AND 31), UNIQUE(company_id)
);
CREATE INDEX IF NOT EXISTS plant_rate_settings_company ON plant_rate_settings(company_id);
CREATE TABLE IF NOT EXISTS plant_cost_splits (
 id TEXT PRIMARY KEY REFERENCES plant_actions(id), company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 class_item_id TEXT REFERENCES mdm_items(id), meter TEXT CHECK(meter IN ('KM','HOUR')), operator_paise INTEGER NOT NULL CHECK(operator_paise>=0), repairs_paise INTEGER NOT NULL CHECK(repairs_paise>=0),
 diesel_paise INTEGER NOT NULL CHECK(diesel_paise>=0), idle_milli INTEGER NOT NULL CHECK(idle_milli>=0)
);
CREATE INDEX IF NOT EXISTS plant_cost_splits_class ON plant_cost_splits(class_item_id,company_id);
CREATE INDEX IF NOT EXISTS plant_cost_splits_company ON plant_cost_splits(company_id);
CREATE TABLE IF NOT EXISTS plant_hire_terms (
 id TEXT PRIMARY KEY REFERENCES plant_actions(id), company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 class_item_id TEXT REFERENCES mdm_items(id), meter TEXT CHECK(meter IN ('KM','HOUR')), basis TEXT NOT NULL CHECK(basis IN ('DAY','HOUR','MONTH')), fuel_included INTEGER NOT NULL, operator_included INTEGER NOT NULL, gst_code TEXT
);
CREATE INDEX IF NOT EXISTS plant_hire_terms_class ON plant_hire_terms(class_item_id,company_id);
CREATE INDEX IF NOT EXISTS plant_hire_terms_company ON plant_hire_terms(company_id);
CREATE TABLE IF NOT EXISTS plant_library_rates (
 id TEXT PRIMARY KEY REFERENCES mdm_catalog(id), company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 machine_id TEXT NOT NULL REFERENCES plant_machines(id), period TEXT NOT NULL,
 source_kind TEXT NOT NULL CHECK(source_kind='MACHINERY'), UNIQUE(company_id,machine_id,period)
);
CREATE INDEX IF NOT EXISTS plant_library_rates_company ON plant_library_rates(company_id);
CREATE INDEX IF NOT EXISTS plant_library_rates_machine_id ON plant_library_rates(machine_id,company_id);
CREATE TABLE IF NOT EXISTS plant_rate_runs (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 period TEXT NOT NULL, sent INTEGER NOT NULL, UNIQUE(company_id,period)
);
CREATE INDEX IF NOT EXISTS plant_rate_runs_company ON plant_rate_runs(company_id);
CREATE TABLE IF NOT EXISTS plant_tank_receipts (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),project_id TEXT NOT NULL,
 store_id TEXT NOT NULL REFERENCES proj_stores(id),day TEXT NOT NULL,litres_milli INTEGER NOT NULL CHECK(litres_milli>0),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS plant_receipt_scope ON plant_tank_receipts(company_id,project_id,day);
CREATE INDEX IF NOT EXISTS plant_receipt_project ON plant_tank_receipts(project_id);
CREATE INDEX IF NOT EXISTS plant_receipt_store ON plant_tank_receipts(store_id);
