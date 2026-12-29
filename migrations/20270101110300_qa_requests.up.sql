-- ERP-103. A request keeps the elements that were picked, and the zone of its date.
-- A draft has these before it has lines: the lines come when it is issued.
ALTER TABLE qa_inspection_requests ADD COLUMN elements_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(elements_json));
ALTER TABLE qa_inspection_requests ADD COLUMN issued_zone TEXT;
UPDATE qa_inspection_requests SET issued_zone='Asia/Kolkata' WHERE issued_at IS NOT NULL;
UPDATE qa_inspection_requests SET elements_json=(SELECT json_group_array(l.element) FROM qa_request_lines l WHERE l.request_id=qa_inspection_requests.id AND l.element<>'' AND l.deleted_at IS NULL);
-- One draft of a person for a planned point: a second save changes the first one.
CREATE UNIQUE INDEX IF NOT EXISTS qa_inspection_requests_draft_key ON qa_inspection_requests(point_id,created_by) WHERE state='DRAFT' AND deleted_at IS NULL;
-- The approved quantities of the elements at the moment when the request was issued,
-- with their sheet and the revision of the drawing. They are planned figures and no
-- measurement. The same allocation of two requests is one quantity of the work.
CREATE TABLE IF NOT EXISTS qa_request_quantities (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 request_id TEXT NOT NULL REFERENCES qa_inspection_requests(id),
 element TEXT NOT NULL,
 element_id TEXT NOT NULL REFERENCES engg_elements(id),
 wbs_code TEXT,
 allocation TEXT NOT NULL,
 kind TEXT NOT NULL,
 item_id TEXT REFERENCES mdm_items(id),
 material TEXT NOT NULL,
 grade TEXT,
 unit TEXT NOT NULL,
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>=0),
 sheet_id TEXT NOT NULL REFERENCES site_quantity_sheets(id),
 sheet_no TEXT NOT NULL,
 basis TEXT,
 revision_id TEXT NOT NULL REFERENCES engg_drawing_revisions(id),
 drawing TEXT NOT NULL,
 gap TEXT,
 UNIQUE(request_id,allocation),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS qa_request_quantities_scope_idx ON qa_request_quantities(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_request_quantities_project_id_idx ON qa_request_quantities(project_id);
CREATE INDEX IF NOT EXISTS qa_request_quantities_element_id_idx ON qa_request_quantities(element_id);
CREATE INDEX IF NOT EXISTS qa_request_quantities_item_id_idx ON qa_request_quantities(item_id);
CREATE INDEX IF NOT EXISTS qa_request_quantities_sheet_id_idx ON qa_request_quantities(sheet_id);
CREATE INDEX IF NOT EXISTS qa_request_quantities_revision_id_idx ON qa_request_quantities(revision_id);
-- What people write to each other on a request. Nothing is decided here.
CREATE TABLE IF NOT EXISTS qa_request_comments (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 request_id TEXT NOT NULL REFERENCES qa_inspection_requests(id),
 words TEXT NOT NULL,
 entered_offline INTEGER NOT NULL DEFAULT 0 CHECK(entered_offline IN (0,1)),
 made_at TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS qa_request_comments_scope_idx ON qa_request_comments(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_request_comments_project_id_idx ON qa_request_comments(project_id);
CREATE INDEX IF NOT EXISTS qa_request_comments_request_id_idx ON qa_request_comments(request_id);
CREATE INDEX IF NOT EXISTS qa_inspection_requests_issued_idx ON qa_inspection_requests(project_id,issued_at);
CREATE INDEX IF NOT EXISTS qa_inspection_requests_finalized_idx ON qa_inspection_requests(project_id,finalized_at);
-- The form of a request, opened from the work, the register and My work.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/qa/inspection-requests/new','Quality',7,'Raise RFI','qa.inspection_request.create','work','ff.qa.p2003',0,13,'2027-01-01','2027-01-01','migration','migration') ON CONFLICT DO NOTHING;
