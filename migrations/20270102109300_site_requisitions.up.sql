-- ERP-093: a requisition of Stores that was asked for from the work desk knows its
-- piece of work, and each of its lines knows the elements that it is for.
ALTER TABLE inv_requisitions ADD COLUMN source_work_item_id TEXT REFERENCES site_work_items(id);
CREATE INDEX IF NOT EXISTS inv_requisitions_source_work_item_id_idx ON inv_requisitions(source_work_item_id);
-- One row for each element in a line. source_key is the name of the need
-- (site/needs.js): the element, its WBS code, the material, the grade and the unit.
-- source_milli is the quantity of the approved sheet in its own unit, quantity_milli
-- its part of the line in the unit of the store. The sheet and the revision stay as
-- they were when it was asked.
CREATE TABLE IF NOT EXISTS inv_requisition_elements (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 requisition_line_id TEXT NOT NULL REFERENCES inv_requisition_lines(id),
 position INTEGER NOT NULL CHECK(position>=0),
 source_key TEXT NOT NULL,
 element_id TEXT NOT NULL REFERENCES engg_elements(id),
 element_code TEXT NOT NULL,
 wbs_code TEXT NOT NULL,
 quantity_line_id TEXT NOT NULL REFERENCES site_quantity_lines(id),
 revision_id TEXT NOT NULL REFERENCES engg_drawing_revisions(id),
 grade TEXT,
 unit TEXT NOT NULL,
 source_milli INTEGER NOT NULL CHECK(source_milli>0),
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>=0),
 UNIQUE(requisition_line_id,source_key),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS inv_requisition_elements_scope_idx ON inv_requisition_elements(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_requisition_elements_project_id_idx ON inv_requisition_elements(project_id);
CREATE INDEX IF NOT EXISTS inv_requisition_elements_element_id_idx ON inv_requisition_elements(element_id);
CREATE INDEX IF NOT EXISTS inv_requisition_elements_quantity_line_id_idx ON inv_requisition_elements(quantity_line_id);
CREATE INDEX IF NOT EXISTS inv_requisition_elements_revision_id_idx ON inv_requisition_elements(revision_id);
CREATE INDEX IF NOT EXISTS inv_requisition_elements_source_idx ON inv_requisition_elements(company_id,project_id,source_key);
