-- The daily progress report (ERP-097). The report gathers what the site entered
-- already: every row names the record that it comes from (source_ref, and the id
-- of the record), and nobody types a figure here.
-- scope       SITE: the report of the Site Engineer. SUPERVISOR: the part of one
--             supervisor, which goes into the report of the site.
-- contract_*  the day of the contract and the days left, as they stood that day.
CREATE TABLE IF NOT EXISTS site_dprs (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 scope TEXT NOT NULL CHECK(scope IN ('SITE','SUPERVISOR')),
 site_id TEXT REFERENCES proj_sites(id),
 day TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','APPROVED')),
 weather TEXT CHECK(weather IN ('CLEAR','CLOUDY','LIGHT_RAIN','HEAVY_RAIN','WIND','FOG')),
 temperature_c INTEGER CHECK(temperature_c BETWEEN -30 AND 60),
 contract_day INTEGER,
 contract_days INTEGER,
 sent_at TEXT,
 approved_at TEXT,
 sent_back TEXT,
 entered_offline INTEGER NOT NULL DEFAULT 0 CHECK(entered_offline IN (0,1)),
 made_at TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS site_dpr_work (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 dpr_id TEXT NOT NULL REFERENCES site_dprs(id),
 position INTEGER NOT NULL,
 measure_id TEXT NOT NULL REFERENCES site_daily_measures(id),
 sheet_id TEXT NOT NULL REFERENCES site_daily_measure_sheets(id),
 source_ref TEXT NOT NULL,
 activity_id TEXT NOT NULL REFERENCES plan_activities(id),
 activity TEXT NOT NULL,
 work TEXT,
 work_item_id TEXT REFERENCES site_work_items(id),
 wbs_code TEXT NOT NULL,
 location TEXT NOT NULL,
 subcontractor_id TEXT REFERENCES ctr_subcontractors(id),
 firm TEXT,
 work_order_item_id TEXT REFERENCES ctr_work_order_items(id),
 unit TEXT NOT NULL,
 planned_milli INTEGER CHECK(planned_milli>0),
 done_milli INTEGER NOT NULL CHECK(done_milli>=0),
 elements_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(elements_json)),
 drawing_refs_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(drawing_refs_json)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS site_dpr_labour (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 dpr_id TEXT NOT NULL REFERENCES site_dprs(id),
 position INTEGER NOT NULL,
 line_id TEXT NOT NULL REFERENCES site_daily_labour_lines(id),
 labour_id TEXT NOT NULL REFERENCES site_daily_labour(id),
 source_ref TEXT NOT NULL,
 category TEXT NOT NULL CHECK(category IN ('STAFF','OWN_GANG','HIRED','SUBCONTRACTOR')),
 subcontractor_id TEXT REFERENCES ctr_subcontractors(id),
 work_order_id TEXT REFERENCES ctr_work_orders(id),
 firm TEXT,
 trade TEXT NOT NULL,
 headcount INTEGER NOT NULL CHECK(headcount>=0),
 needed INTEGER CHECK(needed>=0),
 promised INTEGER CHECK(promised>=0),
 man_days_milli INTEGER NOT NULL CHECK(man_days_milli>=0),
 ot_hours_milli INTEGER NOT NULL DEFAULT 0 CHECK(ot_hours_milli>=0),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS site_dpr_materials (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 dpr_id TEXT NOT NULL REFERENCES site_dprs(id),
 position INTEGER NOT NULL,
 direction TEXT NOT NULL CHECK(direction IN ('RECEIVED','ISSUED')),
 grn_line_id TEXT REFERENCES inv_grn_lines(id),
 issue_id TEXT REFERENCES inv_issues(id),
 source_id TEXT NOT NULL,
 source_ref TEXT NOT NULL,
 item_id TEXT NOT NULL REFERENCES mdm_items(id),
 item TEXT NOT NULL,
 unit TEXT NOT NULL,
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>=0),
 wbs_code TEXT,
 party TEXT,
 CHECK((direction='RECEIVED')=(grn_line_id IS NOT NULL)),
 CHECK((direction='ISSUED')=(issue_id IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS site_dpr_equipment (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 dpr_id TEXT NOT NULL REFERENCES site_dprs(id),
 position INTEGER NOT NULL,
 entry_id TEXT NOT NULL REFERENCES plant_entries(id),
 source_ref TEXT NOT NULL,
 machine_id TEXT NOT NULL REFERENCES plant_machines(id),
 machine TEXT NOT NULL,
 machine_code TEXT NOT NULL,
 shift TEXT NOT NULL,
 operator TEXT,
 working_milli INTEGER NOT NULL CHECK(working_milli>=0),
 idle_milli INTEGER NOT NULL DEFAULT 0 CHECK(idle_milli>=0),
 breakdown_milli INTEGER NOT NULL DEFAULT 0 CHECK(breakdown_milli>=0),
 idle_reason TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS site_dpr_photos (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 dpr_id TEXT NOT NULL REFERENCES site_dprs(id),
 position INTEGER NOT NULL,
 file_id TEXT NOT NULL REFERENCES core_files(id),
 source_kind TEXT NOT NULL CHECK(source_kind IN ('MEASURE','WORK_ITEM','HINDRANCE')),
 source_id TEXT NOT NULL,
 source_ref TEXT NOT NULL,
 caption TEXT NOT NULL,
 taken_at TEXT,
 lat INTEGER,
 lng INTEGER,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS site_dpr_notes (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 dpr_id TEXT NOT NULL REFERENCES site_dprs(id),
 position INTEGER NOT NULL,
 section TEXT NOT NULL CHECK(section IN ('WORK','LABOUR','MATERIAL','MACHINES','HINDRANCES','QUALITY','PHOTOS','NEXT_DAY','GENERAL')),
 kind TEXT NOT NULL CHECK(kind IN ('REMARK','HINDRANCE','REQUEST','INSPECTION','NCR','NEXT','REPORT')),
 source_id TEXT,
 source_ref TEXT,
 text TEXT NOT NULL,
 facts_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(facts_json)),
 CHECK((kind='REMARK')=(source_id IS NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS site_dprs_scope_idx ON site_dprs(company_id,project_id);
CREATE INDEX IF NOT EXISTS site_dprs_project_id_idx ON site_dprs(project_id);
CREATE INDEX IF NOT EXISTS site_dprs_site_id_idx ON site_dprs(site_id);
CREATE INDEX IF NOT EXISTS site_dpr_work_scope_idx ON site_dpr_work(company_id,project_id);
CREATE INDEX IF NOT EXISTS site_dpr_work_project_id_idx ON site_dpr_work(project_id);
CREATE INDEX IF NOT EXISTS site_dpr_work_dpr_id_idx ON site_dpr_work(dpr_id);
CREATE INDEX IF NOT EXISTS site_dpr_work_measure_id_idx ON site_dpr_work(measure_id);
CREATE INDEX IF NOT EXISTS site_dpr_work_sheet_id_idx ON site_dpr_work(sheet_id);
CREATE INDEX IF NOT EXISTS site_dpr_work_activity_id_idx ON site_dpr_work(activity_id);
CREATE INDEX IF NOT EXISTS site_dpr_work_work_item_id_idx ON site_dpr_work(work_item_id);
CREATE INDEX IF NOT EXISTS site_dpr_work_subcontractor_id_idx ON site_dpr_work(subcontractor_id);
CREATE INDEX IF NOT EXISTS site_dpr_work_work_order_item_id_idx ON site_dpr_work(work_order_item_id);
CREATE INDEX IF NOT EXISTS site_dpr_labour_scope_idx ON site_dpr_labour(company_id,project_id);
CREATE INDEX IF NOT EXISTS site_dpr_labour_project_id_idx ON site_dpr_labour(project_id);
CREATE INDEX IF NOT EXISTS site_dpr_labour_dpr_id_idx ON site_dpr_labour(dpr_id);
CREATE INDEX IF NOT EXISTS site_dpr_labour_line_id_idx ON site_dpr_labour(line_id);
CREATE INDEX IF NOT EXISTS site_dpr_labour_labour_id_idx ON site_dpr_labour(labour_id);
CREATE INDEX IF NOT EXISTS site_dpr_labour_subcontractor_id_idx ON site_dpr_labour(subcontractor_id);
CREATE INDEX IF NOT EXISTS site_dpr_labour_work_order_id_idx ON site_dpr_labour(work_order_id);
CREATE INDEX IF NOT EXISTS site_dpr_materials_scope_idx ON site_dpr_materials(company_id,project_id);
CREATE INDEX IF NOT EXISTS site_dpr_materials_project_id_idx ON site_dpr_materials(project_id);
CREATE INDEX IF NOT EXISTS site_dpr_materials_dpr_id_idx ON site_dpr_materials(dpr_id);
CREATE INDEX IF NOT EXISTS site_dpr_materials_grn_line_id_idx ON site_dpr_materials(grn_line_id);
CREATE INDEX IF NOT EXISTS site_dpr_materials_issue_id_idx ON site_dpr_materials(issue_id);
CREATE INDEX IF NOT EXISTS site_dpr_materials_item_id_idx ON site_dpr_materials(item_id);
CREATE INDEX IF NOT EXISTS site_dpr_equipment_scope_idx ON site_dpr_equipment(company_id,project_id);
CREATE INDEX IF NOT EXISTS site_dpr_equipment_project_id_idx ON site_dpr_equipment(project_id);
CREATE INDEX IF NOT EXISTS site_dpr_equipment_dpr_id_idx ON site_dpr_equipment(dpr_id);
CREATE INDEX IF NOT EXISTS site_dpr_equipment_entry_id_idx ON site_dpr_equipment(entry_id);
CREATE INDEX IF NOT EXISTS site_dpr_equipment_machine_id_idx ON site_dpr_equipment(machine_id);
CREATE INDEX IF NOT EXISTS site_dpr_photos_scope_idx ON site_dpr_photos(company_id,project_id);
CREATE INDEX IF NOT EXISTS site_dpr_photos_project_id_idx ON site_dpr_photos(project_id);
CREATE INDEX IF NOT EXISTS site_dpr_photos_dpr_id_idx ON site_dpr_photos(dpr_id);
CREATE INDEX IF NOT EXISTS site_dpr_photos_file_id_idx ON site_dpr_photos(file_id);
CREATE INDEX IF NOT EXISTS site_dpr_notes_scope_idx ON site_dpr_notes(company_id,project_id);
CREATE INDEX IF NOT EXISTS site_dpr_notes_project_id_idx ON site_dpr_notes(project_id);
CREATE INDEX IF NOT EXISTS site_dpr_notes_dpr_id_idx ON site_dpr_notes(dpr_id);
CREATE INDEX IF NOT EXISTS site_dprs_day_idx ON site_dprs(company_id,project_id,day);
-- One report of a site and day, and one of each supervisor.
CREATE UNIQUE INDEX IF NOT EXISTS site_dprs_day_key ON site_dprs(company_id,project_id,coalesce(site_id,''),day,scope,CASE scope WHEN 'SITE' THEN '' ELSE created_by END) WHERE deleted_at IS NULL;
-- The Site Engineer checks the part of a supervisor, the Construction Manager the
-- report of the site. Provisional until Step 24.
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('SITE_DPR:1','SITE_DPR',1,'[{"code":"SE","role":"SE","label":"Site Engineer check","when":{"field":"scope","equals":"SUPERVISOR"},"reason":"the report of the site"},{"code":"CM","role":"CM","label":"Construction Manager","when":{"field":"scope","equals":"SITE"},"reason":"it goes into the report of the site"}]',1,'2027-01-02','migration','2027-01-02','migration') ON CONFLICT DO NOTHING;
INSERT INTO qa_formats(id,module,format_no,title,revision,revised_on,orientation,copy_marks,reason,state,created_at,created_by,updated_at,updated_by) VALUES
('CLS/SIT/F-01:0','SIT','CLS/SIT/F-01','Daily progress report',0,'2026-12-29','portrait','[]','First layout','ACTIVE','2027-01-02','migration','2027-01-02','migration') ON CONFLICT DO NOTHING;
