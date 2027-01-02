-- ERP-148. The stage schedule of a part as the tender prints it. The lines stay the ones of
-- Step 11 (proj_payment_stages); these columns say what the tender says of each of them. A
-- change of the schedule is a paper that keeps the schedule before and after it: the versions.
ALTER TABLE proj_payment_stages ADD COLUMN level TEXT CHECK(level IN ('GROUP','BLOCK','SUBTYPE','ACTIVITY','SUBACTIVITY'));
ALTER TABLE proj_payment_stages ADD COLUMN annexure_ref TEXT;
ALTER TABLE proj_payment_stages ADD COLUMN sno TEXT;
-- How the % of the tender is meant: of the line above, of the part, or of the item of the annexure.
ALTER TABLE proj_payment_stages ADD COLUMN weight_mode TEXT CHECK(weight_mode IN ('OF_PARENT','OF_PART','OF_ITEM'));
ALTER TABLE proj_payment_stages ADD COLUMN basis_note TEXT;
ALTER TABLE proj_payment_stages ADD COLUMN pro_rata_allowed INTEGER CHECK(pro_rata_allowed IN (0,1));
ALTER TABLE proj_payment_stages ADD COLUMN pro_rata_unit TEXT;
ALTER TABLE proj_payment_stages ADD COLUMN evidence_json TEXT CHECK(evidence_json IS NULL OR json_valid(evidence_json));
ALTER TABLE proj_payment_stages ADD COLUMN own_line INTEGER NOT NULL DEFAULT 0 CHECK(own_line IN (0,1));
CREATE TABLE IF NOT EXISTS bill_stage_changes (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 contract_id TEXT NOT NULL REFERENCES proj_contracts(id),
 part_id TEXT NOT NULL REFERENCES proj_payment_parts(id),
 reference TEXT NOT NULL,
 template_key TEXT,
 before_json TEXT NOT NULL CHECK(json_valid(before_json)),
 after_json TEXT NOT NULL CHECK(json_valid(after_json)),
 points_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(points_json)),
 reason TEXT NOT NULL,
 -- The client's letter. A change of the WBS codes or of the evidence alone needs none.
 file_id TEXT REFERENCES core_files(id),
 state TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK(state IN ('SUBMITTED','RETURNED','WITHDRAWN','APPROVED')),
 sent_back TEXT,
 in_force_from TEXT,
 UNIQUE(company_id,reference),
 CHECK((state='APPROVED')=(in_force_from IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bill_stage_changes_scope_idx ON bill_stage_changes(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_stage_changes_project_id_idx ON bill_stage_changes(project_id);
CREATE INDEX IF NOT EXISTS bill_stage_changes_contract_id_idx ON bill_stage_changes(contract_id);
CREATE INDEX IF NOT EXISTS bill_stage_changes_part_id_idx ON bill_stage_changes(part_id);
CREATE INDEX IF NOT EXISTS bill_stage_changes_file_id_idx ON bill_stage_changes(file_id);
CREATE UNIQUE INDEX IF NOT EXISTS bill_stage_changes_open_key ON bill_stage_changes(company_id,part_id) WHERE state IN ('SUBMITTED','RETURNED') AND deleted_at IS NULL;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('BILL_STAGE_CHANGE:1','BILL_STAGE_CHANGE',1,'[{"code":"PM","role":"PM","label":"Project Manager","when":{"field":"makerRole","except":"PM"},"reason":"The Project Manager made the change"},{"code":"PD","role":"PD","label":"Project Director"}]',1,'2027-01-06','migration','2027-01-06','migration') ON CONFLICT(id) DO UPDATE SET active=1;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/bill/stages/master','Client billing',10,'Stage master','bill.home.view','erp.group.commercial','ff.bill.p2228',1,35,'2027-01-06','2027-01-06','migration','migration') ON CONFLICT DO NOTHING;
