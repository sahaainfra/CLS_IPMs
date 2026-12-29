-- The library of the schedules of rates: chapters, full items, correction slips and cost indexes with their release.
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.mdm.p0650:default:*','ff.mdm.p0650','default','*',0,'20261231136100_mdm_sor_library','2026-12-31','migration','2026-12-31','migration'),
('ff.mdm.p0650:environment:development','ff.mdm.p0650','environment','development',1,'20261231136100_mdm_sor_library','2026-12-31','migration','2026-12-31','migration'),
('ff.mdm.p0650:environment:test','ff.mdm.p0650','environment','test',1,'20261231136100_mdm_sor_library','2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
-- The schedules stand in the menu under Tenders. The tabs of the rate pages open them from Estimates as before.
UPDATE ui_navigation_entries SET group_name='Tenders',group_order=17,label='Rate schedules',menu=1,position=40 WHERE id='/admin/schedule-of-rates';
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/admin/schedule-of-rates/book','Tenders',17,'Schedule book','mdm.analyse.view','folder','ff.mdm.p0650',0,41,'2026-12-31','2026-12-31','migration','migration'),
('/admin/schedule-of-rates/cost-index','Tenders',17,'Cost index','mdm.analyse.view','folder','ff.mdm.p0650',0,42,'2026-12-31','2026-12-31','migration','migration') ON CONFLICT DO NOTHING;
ALTER TABLE ra_sor_books ADD COLUMN title TEXT;
CREATE TABLE IF NOT EXISTS ra_sor_chapters (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 book_id TEXT NOT NULL REFERENCES ra_sor_books(id),
 code TEXT NOT NULL,
 title TEXT NOT NULL,
 position INTEGER NOT NULL DEFAULT 0,
 notes TEXT,
 UNIQUE(book_id,code),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ra_sor_chapters_project ON ra_sor_chapters(project_id,company_id);
CREATE INDEX IF NOT EXISTS ra_sor_chapters_company ON ra_sor_chapters(company_id);
-- One slip of an authority over one edition. A released slip counts from its day; the edition itself stays.
CREATE TABLE IF NOT EXISTS ra_sor_corrections (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 book_id TEXT NOT NULL REFERENCES ra_sor_books(id),
 number TEXT NOT NULL,
 slip_date TEXT NOT NULL,
 effective_from TEXT NOT NULL,
 source_note TEXT,
 file_id TEXT REFERENCES core_files(id),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED')),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS ra_sor_corrections_number ON ra_sor_corrections(book_id,number) WHERE deleted_at IS NULL AND state NOT IN ('REJECTED','WITHDRAWN');
CREATE INDEX IF NOT EXISTS ra_sor_corrections_book ON ra_sor_corrections(book_id,state,effective_from);
CREATE INDEX IF NOT EXISTS ra_sor_corrections_project ON ra_sor_corrections(project_id,company_id);
CREATE INDEX IF NOT EXISTS ra_sor_corrections_company ON ra_sor_corrections(company_id);
CREATE INDEX IF NOT EXISTS ra_sor_corrections_file ON ra_sor_corrections(file_id);
ALTER TABLE ra_sor_items ADD COLUMN item_text TEXT;
ALTER TABLE ra_sor_items ADD COLUMN sort_key TEXT;
ALTER TABLE ra_sor_items ADD COLUMN rate_kind TEXT NOT NULL DEFAULT 'RATE' CHECK(rate_kind IN ('RATE','NOT_PRICED','AS_PER_ANALYSIS'));
ALTER TABLE ra_sor_items ADD COLUMN rate_labour_paise INTEGER CHECK(rate_labour_paise>=0);
ALTER TABLE ra_sor_items ADD COLUMN rate_material_paise INTEGER CHECK(rate_material_paise>=0);
ALTER TABLE ra_sor_items ADD COLUMN rate_note TEXT;
ALTER TABLE ra_sor_items ADD COLUMN region_rates_json TEXT;
ALTER TABLE ra_sor_items ADD COLUMN data_book_ref TEXT;
ALTER TABLE ra_sor_items ADD COLUMN is_deleted_in_edition INTEGER NOT NULL DEFAULT 0 CHECK(is_deleted_in_edition IN (0,1));
-- An item that a slip added. It counts from the day of the slip.
ALTER TABLE ra_sor_items ADD COLUMN correction_id TEXT REFERENCES ra_sor_corrections(id);
CREATE INDEX IF NOT EXISTS ra_sor_items_correction ON ra_sor_items(correction_id);
CREATE INDEX IF NOT EXISTS ra_sor_items_order ON ra_sor_items(book_id,sort_key);
CREATE TABLE IF NOT EXISTS ra_sor_correction_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 correction_id TEXT NOT NULL REFERENCES ra_sor_corrections(id),
 action TEXT NOT NULL CHECK(action IN ('ADD','CHANGE','DELETE')),
 -- 1 for a line under a heading whose words the slip changes: the maker did not write it.
 by_heading INTEGER NOT NULL DEFAULT 0 CHECK(by_heading IN (0,1)),
 item_id TEXT REFERENCES ra_sor_items(id),
 code TEXT NOT NULL,
 chapter_id TEXT,
 level INTEGER NOT NULL,
 rate_kind TEXT NOT NULL DEFAULT 'RATE',
 old_description TEXT, old_unit TEXT, old_rate_paise INTEGER, old_region_rates_json TEXT,
 item_text TEXT, full_description TEXT NOT NULL, unit TEXT NOT NULL, rate_paise INTEGER NOT NULL,
 rate_labour_paise INTEGER, rate_material_paise INTEGER, rate_note TEXT, region_rates_json TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS ra_sor_correction_lines_code ON ra_sor_correction_lines(correction_id,code) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ra_sor_correction_lines_item ON ra_sor_correction_lines(item_id);
CREATE INDEX IF NOT EXISTS ra_sor_correction_lines_project ON ra_sor_correction_lines(project_id,company_id);
CREATE INDEX IF NOT EXISTS ra_sor_correction_lines_company ON ra_sor_correction_lines(company_id);
-- A cost index may hold for every book of an authority and a year (no book code), and a rejected one no longer blocks its day.
CREATE TABLE ra_cost_indexes_new (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 authority_id TEXT NOT NULL REFERENCES ra_sor_authorities(id),
 book_code TEXT,
 year_label TEXT NOT NULL,
 place TEXT NOT NULL,
 state_code TEXT,
 index_milli INTEGER NOT NULL CHECK(index_milli>0),
 effective_from TEXT NOT NULL,
 effective_to TEXT,
 circular TEXT,
 source_note TEXT,
 file_id TEXT REFERENCES core_files(id),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED','SUPERSEDED'))
);
INSERT INTO ra_cost_indexes_new(id,company_id,created_at,created_by,updated_at,updated_by,deleted_at,version,authority_id,book_code,year_label,place,state_code,index_milli,effective_from,effective_to,source_note,file_id,state)
 SELECT id,company_id,created_at,created_by,updated_at,updated_by,deleted_at,version,authority_id,book_code,year_label,place,state_code,index_milli,effective_from,effective_to,source_note,file_id,state FROM ra_cost_indexes;
DROP TABLE ra_cost_indexes;
ALTER TABLE ra_cost_indexes_new RENAME TO ra_cost_indexes;
CREATE UNIQUE INDEX ra_cost_indexes_day ON ra_cost_indexes(company_id,authority_id,coalesce(book_code,''),year_label,place COLLATE NOCASE,effective_from) WHERE deleted_at IS NULL AND state NOT IN ('REJECTED','WITHDRAWN');
CREATE INDEX ra_cost_indexes_authority ON ra_cost_indexes(authority_id);
CREATE INDEX ra_cost_indexes_file ON ra_cost_indexes(file_id);
