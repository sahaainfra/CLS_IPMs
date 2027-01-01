-- ERP-105. No concrete before the OK: a hold point that the Quality Manager waived or
-- opened again keeps who, when and why; a pour card keeps when the curing began; and a
-- request for concrete that was asked for from the work desk knows its elements.
ALTER TABLE qa_planned_points ADD COLUMN waived_at TEXT;
ALTER TABLE qa_planned_points ADD COLUMN reopened_by TEXT REFERENCES iam_users(id);
ALTER TABLE qa_planned_points ADD COLUMN reopened_at TEXT;
ALTER TABLE qa_planned_points ADD COLUMN reopened_reason TEXT;
CREATE INDEX IF NOT EXISTS qa_planned_points_reopened_by_idx ON qa_planned_points(reopened_by);
ALTER TABLE qa_pour_cards ADD COLUMN curing_from TEXT;
ALTER TABLE rmc_pours ADD COLUMN source_work_item_id TEXT REFERENCES site_work_items(id);
CREATE INDEX IF NOT EXISTS rmc_pours_source_work_item_id_idx ON rmc_pours(source_work_item_id);
-- One row for each element of a request. source_key is the name of the need
-- (site/needs.js), so that no element is asked for twice. The sheet and the revision
-- stay as they were when it was asked.
CREATE TABLE IF NOT EXISTS rmc_request_elements (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 pour_id TEXT NOT NULL REFERENCES rmc_pours(id),
 position INTEGER NOT NULL CHECK(position>=0),
 source_key TEXT NOT NULL,
 element_id TEXT NOT NULL REFERENCES engg_elements(id),
 element_code TEXT NOT NULL,
 wbs_code TEXT NOT NULL,
 quantity_line_id TEXT NOT NULL REFERENCES site_quantity_lines(id),
 revision_id TEXT NOT NULL REFERENCES engg_drawing_revisions(id),
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 UNIQUE(pour_id,source_key),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS rmc_request_elements_scope_idx ON rmc_request_elements(company_id,project_id);
CREATE INDEX IF NOT EXISTS rmc_request_elements_project_id_idx ON rmc_request_elements(project_id);
CREATE INDEX IF NOT EXISTS rmc_request_elements_element_id_idx ON rmc_request_elements(element_id);
CREATE INDEX IF NOT EXISTS rmc_request_elements_quantity_line_id_idx ON rmc_request_elements(quantity_line_id);
CREATE INDEX IF NOT EXISTS rmc_request_elements_revision_id_idx ON rmc_request_elements(revision_id);
CREATE INDEX IF NOT EXISTS rmc_request_elements_source_idx ON rmc_request_elements(company_id,project_id,source_key);
-- The second tab of the page of the pour cards.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/qa/hold-points','Quality',7,'Hold points','qa.pour_card.view','work','ff.qa.p2005',0,15,'2027-01-02','2027-01-02','migration','migration') ON CONFLICT DO NOTHING;
