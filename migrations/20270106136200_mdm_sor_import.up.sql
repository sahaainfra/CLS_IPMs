-- The import of a schedule of rates from Excel: the file with its hash, how its columns were read, and where each item came from.
CREATE TABLE IF NOT EXISTS ra_sor_imports (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 authority_id TEXT NOT NULL REFERENCES ra_sor_authorities(id),
 discipline TEXT NOT NULL,
 book_kind TEXT NOT NULL,
 code TEXT NOT NULL,
 title TEXT,
 state_code TEXT,
 region_label TEXT NOT NULL,
 year_label TEXT NOT NULL,
 effective_from TEXT NOT NULL,
 effective_to TEXT,
 source_note TEXT,
 file_id TEXT NOT NULL REFERENCES core_files(id),
 sha256 TEXT NOT NULL,
 sheets_json TEXT NOT NULL,
 units_json TEXT NOT NULL DEFAULT '{}',
 counts_json TEXT NOT NULL,
 mapped_from TEXT,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SAVED')),
 book_id TEXT REFERENCES ra_sor_books(id),
 saved_at TEXT,
 CHECK(state='DRAFT' OR (book_id IS NOT NULL AND saved_at IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ra_sor_imports_company ON ra_sor_imports(company_id,created_at);
CREATE INDEX IF NOT EXISTS ra_sor_imports_project ON ra_sor_imports(project_id,company_id);
CREATE INDEX IF NOT EXISTS ra_sor_imports_authority ON ra_sor_imports(authority_id);
CREATE INDEX IF NOT EXISTS ra_sor_imports_file ON ra_sor_imports(file_id);
CREATE INDEX IF NOT EXISTS ra_sor_imports_book ON ra_sor_imports(book_id);
-- What each column of a book was, by the words of its heading. Next year's file of the same book starts with it.
CREATE TABLE IF NOT EXISTS ra_sor_import_maps (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 authority_id TEXT NOT NULL REFERENCES ra_sor_authorities(id),
 code TEXT NOT NULL,
 year_label TEXT NOT NULL,
 columns_json TEXT NOT NULL,
 units_json TEXT NOT NULL DEFAULT '{}',
 UNIQUE(company_id,authority_id,code)
);
CREATE INDEX IF NOT EXISTS ra_sor_import_maps_authority ON ra_sor_import_maps(authority_id);
-- Every item of an imported edition is traced to its sheet and row. An item of a data book keeps the inputs of its analysis.
ALTER TABLE ra_sor_items ADD COLUMN source_sheet TEXT;
ALTER TABLE ra_sor_items ADD COLUMN source_row INTEGER;
ALTER TABLE ra_sor_items ADD COLUMN inputs_json TEXT;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.mdm.p0651:default:*','ff.mdm.p0651','default','*',0,'20270106136200_mdm_sor_import','2027-01-06','migration','2027-01-06','migration'),
('ff.mdm.p0651:environment:development','ff.mdm.p0651','environment','development',1,'20270106136200_mdm_sor_import','2027-01-06','migration','2027-01-06','migration'),
('ff.mdm.p0651:environment:test','ff.mdm.p0651','environment','test',1,'20270106136200_mdm_sor_import','2027-01-06','migration','2027-01-06','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/admin/schedule-of-rates/import','Tenders',17,'Import a schedule','mdm.sor.import','folder','ff.mdm.p0651',0,43,'2027-01-06','2027-01-06','migration','migration') ON CONFLICT DO NOTHING;
