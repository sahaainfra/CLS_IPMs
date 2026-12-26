CREATE TABLE IF NOT EXISTS ctr_measurement_books (
id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
work_order_id TEXT NOT NULL REFERENCES ctr_work_orders(id), book_no TEXT NOT NULL, pages_used INTEGER NOT NULL DEFAULT 0, UNIQUE(company_id,project_id,book_no),
FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ctr_measurement_books_company_id ON ctr_measurement_books(company_id,project_id);
CREATE TABLE IF NOT EXISTS site_daily_measures (
id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
day TEXT NOT NULL, activity_id TEXT NOT NULL REFERENCES plan_activities(id), location TEXT NOT NULL, boq_line_id TEXT NOT NULL, wbs_code TEXT NOT NULL, unit TEXT NOT NULL,
quantity_milli INTEGER NOT NULL CHECK(quantity_milli>=0), planned_qty INTEGER NOT NULL DEFAULT 0, done_by TEXT NOT NULL CHECK(done_by IN ('OWN','SUBCONTRACTOR')), subcontractor_id TEXT, work_order_item_id TEXT,
owner_id TEXT NOT NULL, reviewer_id TEXT, supervisor_id TEXT, foreman_name TEXT, crew INTEGER, crew_needed INTEGER, labour_rate_paise INTEGER, material_rate_paise INTEGER, proof_files TEXT NOT NULL DEFAULT '[]', proof_note TEXT, history TEXT NOT NULL DEFAULT '[]', state TEXT NOT NULL DEFAULT 'DRAFT', reason TEXT, delegate_id TEXT, delegate_until TEXT,
CHECK(done_by='OWN' OR (subcontractor_id IS NOT NULL AND work_order_item_id IS NOT NULL)),
FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS site_daily_measures_company_id ON site_daily_measures(company_id,project_id);
CREATE INDEX IF NOT EXISTS site_daily_measures_activity_id ON site_daily_measures(activity_id);
CREATE INDEX IF NOT EXISTS site_daily_measures_work_order_item_id ON site_daily_measures(work_order_item_id,location,day);
CREATE TABLE IF NOT EXISTS ctr_jms_daily_links (
id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
line_id TEXT NOT NULL REFERENCES ctr_measurement_lines(id), daily_id TEXT NOT NULL REFERENCES site_daily_measures(id), proofs TEXT NOT NULL, UNIQUE(line_id,daily_id),
FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ctr_jms_daily_links_company_id ON ctr_jms_daily_links(company_id,project_id);
CREATE INDEX IF NOT EXISTS ctr_jms_daily_links_daily_id ON ctr_jms_daily_links(daily_id);
ALTER TABLE ctr_measurements ADD COLUMN page_end INTEGER;
ALTER TABLE ctr_measurements ADD COLUMN location TEXT;
ALTER TABLE ctr_measurements ADD COLUMN drawing TEXT;
ALTER TABLE ctr_measurements ADD COLUMN drawing_revision TEXT;
ALTER TABLE ctr_measurements ADD COLUMN diary_day TEXT;
ALTER TABLE ctr_measurements ADD COLUMN order_revision INTEGER;
ALTER TABLE ctr_measurements ADD COLUMN pm_required INTEGER DEFAULT 0;
ALTER TABLE ctr_measurements ADD COLUMN sign_check TEXT;
ALTER TABLE ctr_measurements ADD COLUMN sent_at TEXT;
ALTER TABLE ctr_measurements ADD COLUMN masked_mobile TEXT;
ALTER TABLE ctr_measurements ADD COLUMN attempts INTEGER DEFAULT 0;
ALTER TABLE ctr_measurements ADD COLUMN sign_place TEXT;
ALTER TABLE ctr_measurements ADD COLUMN remark TEXT;
ALTER TABLE ctr_measurements ADD COLUMN representative TEXT;
ALTER TABLE ctr_measurement_lines ADD COLUMN boq_line_id TEXT;
ALTER TABLE ctr_measurement_lines ADD COLUMN wbs_code TEXT;
ALTER TABLE ctr_measurement_lines ADD COLUMN activity_id TEXT;
ALTER TABLE ctr_measurement_lines ADD COLUMN location TEXT;
ALTER TABLE ctr_measurement_lines ADD COLUMN drawing_refs_json TEXT;
ALTER TABLE ctr_measurement_lines ADD COLUMN working TEXT;
ALTER TABLE ctr_measurement_lines ADD COLUMN previous_milli INTEGER;
ALTER TABLE ctr_measurement_lines ADD COLUMN claim_milli INTEGER;
ALTER TABLE ctr_measurement_lines ADD COLUMN part_bp INTEGER;
ALTER TABLE ctr_measurement_lines ADD COLUMN balance_of TEXT;
ALTER TABLE ctr_measurement_lines ADD COLUMN rate_paise INTEGER;
ALTER TABLE ctr_measurement_lines ADD COLUMN limit_milli INTEGER;
ALTER TABLE ctr_measurement_lines ADD COLUMN unit TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS ctr_jms_single_balance ON ctr_measurement_lines(balance_of) WHERE deleted_at IS NULL AND balance_of IS NOT NULL;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/measurements',group_name,group_order,'Measurements','ctr.jms.view','folder','ff.ctr.p1707',1,30,'2026-12-26','2026-12-26','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/measurement-books',group_name,group_order,'Measurement books','ctr.jms.view','folder','ff.ctr.p1707',1,31,'2026-12-26','2026-12-26','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/measurements/new',group_name,group_order,'New measurement','ctr.jms.create','folder','ff.ctr.p1707',0,32,'2026-12-26','2026-12-26','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
CREATE INDEX IF NOT EXISTS ctr_book_order ON ctr_measurement_books(work_order_id);
CREATE INDEX IF NOT EXISTS ctr_daily_line ON ctr_jms_daily_links(line_id);
CREATE INDEX IF NOT EXISTS ctr_measurement_books_project ON ctr_measurement_books(project_id,company_id);
CREATE INDEX IF NOT EXISTS site_daily_measures_project ON site_daily_measures(project_id,company_id);
CREATE INDEX IF NOT EXISTS ctr_jms_daily_links_project ON ctr_jms_daily_links(project_id,company_id);
