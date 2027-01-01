-- ERP-134. The bill from the measurement book, its checklist and its gates.
-- The papers that go with a bill: the registers, the covering letter, the evidence of an
-- own line of the checklist. One of a kind for a bill; a newer one takes its place.
CREATE TABLE IF NOT EXISTS bill_papers (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 bill_id TEXT NOT NULL REFERENCES bill_bills(id),
 kind TEXT NOT NULL CHECK(kind IN ('TEST_REGISTER','MAS_REGISTER','HINDRANCE_REGISTER','MATERIAL_BILLS','COVERING_LETTER','LINE')),
 -- The own line of the checklist that the paper answers.
 line_key TEXT NOT NULL DEFAULT '',
 number TEXT,
 note TEXT,
 file_id TEXT REFERENCES core_files(id),
 CHECK((kind='LINE')=(line_key<>'')),
 CHECK(file_id IS NOT NULL OR (kind='LINE' AND note IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bill_papers_scope_idx ON bill_papers(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_papers_project_id_idx ON bill_papers(project_id);
CREATE INDEX IF NOT EXISTS bill_papers_bill_id_idx ON bill_papers(bill_id);
CREATE INDEX IF NOT EXISTS bill_papers_file_id_idx ON bill_papers(file_id);
CREATE UNIQUE INDEX IF NOT EXISTS bill_papers_one_key ON bill_papers(bill_id,kind,line_key) WHERE deleted_at IS NULL;
-- Why a bill was replaced by its next revision, before the client certified it.
ALTER TABLE bill_bills ADD COLUMN superseded_reason TEXT;
-- The gates of a line as they stood when the line was made or the bill was sent.
ALTER TABLE bill_client_bill_items ADD COLUMN gates_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(gates_json));
-- The line of the checklist that a release is for. The gate says its kind only.
ALTER TABLE bill_gate_log ADD COLUMN line_key TEXT;
-- Who answers for an own line of the checklist.
ALTER TABLE bill_checklist_changes ADD COLUMN owner_role TEXT;
ALTER TABLE bill_checklist_changes ADD COLUMN sent_back TEXT;
-- One proposal at a time for a line of a contract.
CREATE UNIQUE INDEX IF NOT EXISTS bill_checklist_changes_open_key ON bill_checklist_changes(company_id,contract_id,line_key) WHERE state IN ('DRAFT','SUBMITTED','RETURNED') AND deleted_at IS NULL;
-- The Billing Manager proposes, the Project Manager approves.
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('BILL_CHECKLIST:1','BILL_CHECKLIST',1,'[{"code":"PM","role":"PM","label":"Project Manager"}]',1,'2027-01-03','migration','2027-01-03','migration') ON CONFLICT DO NOTHING;
-- Two pages of the bill, opened from the list of the bills and not from the menu.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/bill/client-bill-new','Client billing',10,'New bill','bill.client_bill.prepare','erp.group.commercial','ff.bill.p2214',0,35,'2027-01-03','2027-01-03','migration','migration'),
('/bill/bills','Client billing',10,'Bill checklist','bill.home.view','erp.group.commercial','ff.bill.p2214',0,35,'2027-01-03','2027-01-03','migration','migration') ON CONFLICT DO NOTHING;
