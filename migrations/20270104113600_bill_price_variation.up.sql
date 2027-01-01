-- ERP-136. Price variation bills by the formula of the contract, and the check of the
-- material before each bill.
-- How the amount of an escalation bill was worked out: the value of the work, every
-- component with its indices, and what the statement still waits for. One for a bill.
CREATE TABLE IF NOT EXISTS bill_escalation_statements (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 bill_id TEXT NOT NULL UNIQUE REFERENCES bill_bills(id),
 value_paise INTEGER NOT NULL CHECK(value_paise>=0),
 amount_paise INTEGER NOT NULL,
 working_json TEXT NOT NULL CHECK(json_valid(working_json)),
 waiting_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(waiting_json)),
 worked_at TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bill_escalation_statements_scope_idx ON bill_escalation_statements(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_escalation_statements_project_id_idx ON bill_escalation_statements(project_id);
-- The paper of the index, beside the words that name it.
ALTER TABLE ctr_pv_indices ADD COLUMN source_file_id TEXT REFERENCES core_files(id);
CREATE INDEX IF NOT EXISTS ctr_pv_indices_source_file_id_idx ON ctr_pv_indices(source_file_id);
-- The check of a material: from which day it counts, the items and months behind it, the
-- newest rate of Stores for what is above the limit, and our explanation for the client.
ALTER TABLE bill_consumption_checks ADD COLUMN from_on TEXT;
ALTER TABLE bill_consumption_checks ADD COLUMN working_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(working_json));
ALTER TABLE bill_consumption_checks ADD COLUMN rate_paise INTEGER CHECK(rate_paise>=0);
ALTER TABLE bill_consumption_checks ADD COLUMN explanation TEXT;
ALTER TABLE bill_consumption_checks ADD COLUMN explained_by TEXT REFERENCES iam_users(id);
ALTER TABLE bill_consumption_checks ADD COLUMN explained_at TEXT;
CREATE INDEX IF NOT EXISTS bill_consumption_checks_explained_by_idx ON bill_consumption_checks(explained_by);
-- The second tab of the page, opened from the first and not from the menu.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/bill/consumption','Client billing',10,'Material consumption','bill.home.view','erp.group.commercial','ff.bill.p2216',0,37,'2027-01-04','2027-01-04','migration','migration') ON CONFLICT DO NOTHING;
