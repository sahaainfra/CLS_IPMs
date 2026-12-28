-- ERP-072A: who said that a material needs a test, and why.
CREATE TABLE IF NOT EXISTS inv_test_marks (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 category_code TEXT,
 item_id TEXT REFERENCES mdm_items(id),
 -- Empty: the item goes by its category again.
 needs_test INTEGER CHECK(needs_test IN (0,1)),
 reason TEXT NOT NULL,
 CHECK((category_code IS NULL)<>(item_id IS NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS inv_test_marks_company_id_project_id_idx ON inv_test_marks(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_test_marks_project_id_idx ON inv_test_marks(project_id);
CREATE INDEX IF NOT EXISTS inv_test_marks_item_id_idx ON inv_test_marks(item_id);
-- Cement and steel need a test until the Quality Manager says otherwise.
UPDATE mdm_catalog SET needs_test=1 WHERE page='categories' AND code IN ('CEM','STL') AND needs_test IS NULL AND deleted_at IS NULL;
