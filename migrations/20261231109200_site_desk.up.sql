-- The approved quantities of the elements of a drawing: a sheet for one revision
-- and its lines. They tell the daily planning what an element needs. They are no
-- measurement, no stock and no bill. Quantities are thousandths.
CREATE TABLE IF NOT EXISTS site_quantity_sheets (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 drawing_id TEXT NOT NULL REFERENCES engg_drawings(id),
 revision_id TEXT NOT NULL REFERENCES engg_drawing_revisions(id),
 basis TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','APPROVED','REPLACED')),
 sent_at TEXT,
 approved_at TEXT,
 approved_by TEXT REFERENCES iam_users(id),
 sent_back TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- kind says how the material comes: from Stores, or as ready concrete. item_id is
-- empty while the material has no code in the master; such a line is not asked for.
CREATE TABLE IF NOT EXISTS site_quantity_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 sheet_id TEXT NOT NULL REFERENCES site_quantity_sheets(id),
 position INTEGER NOT NULL,
 element_id TEXT NOT NULL REFERENCES engg_elements(id),
 kind TEXT NOT NULL CHECK(kind IN ('STORE','CONCRETE')),
 item_id TEXT REFERENCES mdm_items(id),
 material TEXT NOT NULL,
 grade TEXT,
 unit TEXT NOT NULL,
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 note TEXT,
 CHECK(kind='STORE' OR grade IS NOT NULL),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS site_quantity_sheets_scope_idx ON site_quantity_sheets(company_id,project_id);
CREATE INDEX IF NOT EXISTS site_quantity_sheets_project_id_idx ON site_quantity_sheets(project_id);
CREATE INDEX IF NOT EXISTS site_quantity_sheets_drawing_id_idx ON site_quantity_sheets(drawing_id);
CREATE INDEX IF NOT EXISTS site_quantity_sheets_revision_id_idx ON site_quantity_sheets(revision_id);
CREATE INDEX IF NOT EXISTS site_quantity_sheets_approved_by_idx ON site_quantity_sheets(approved_by);
CREATE INDEX IF NOT EXISTS site_quantity_lines_scope_idx ON site_quantity_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS site_quantity_lines_project_id_idx ON site_quantity_lines(project_id);
CREATE INDEX IF NOT EXISTS site_quantity_lines_sheet_id_idx ON site_quantity_lines(sheet_id);
CREATE INDEX IF NOT EXISTS site_quantity_lines_element_id_idx ON site_quantity_lines(element_id);
CREATE INDEX IF NOT EXISTS site_quantity_lines_item_id_idx ON site_quantity_lines(item_id);
-- One sheet in force and one on its way for each revision of a drawing.
CREATE UNIQUE INDEX IF NOT EXISTS site_quantity_sheets_force_key ON site_quantity_sheets(revision_id) WHERE state='APPROVED' AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS site_quantity_sheets_open_key ON site_quantity_sheets(revision_id) WHERE state IN ('DRAFT','SUBMITTED') AND deleted_at IS NULL;
-- Who approves, provisional until Step 24. The Quantity Surveyor never checks the
-- own sheet.
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('SITE_QUANTITIES:1','SITE_QUANTITIES',1,'[{"code":"QS","role":"QS","label":"Quantity Surveyor check","when":{"field":"makerRole","except":"QS"},"reason":"maker is the Quantity Surveyor"},{"code":"PM","role":"PM","label":"Project Manager"}]',1,'2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/site/quantities','Site work',5,'Element quantities','site.quantity.view','site','ff.site.p1903',1,22,'2026-12-31','2026-12-31','migration','migration') ON CONFLICT DO NOTHING;
