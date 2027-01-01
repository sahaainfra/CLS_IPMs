-- ERP-146. The billing type of each part of a client contract. Step 11 holds the type
-- (proj_payment_parts.basis); this is the paper by which it changes, with the agreement of
-- the client. One open change at a time for a contract.
CREATE TABLE IF NOT EXISTS bill_type_changes (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 contract_id TEXT NOT NULL REFERENCES proj_contracts(id),
 reference TEXT NOT NULL,
 -- [{ partId, name, before, after }]: the keys of the billing types.
 changes_json TEXT NOT NULL CHECK(json_valid(changes_json)),
 reason TEXT NOT NULL,
 file_id TEXT NOT NULL REFERENCES core_files(id),
 state TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK(state IN ('SUBMITTED','RETURNED','WITHDRAWN','APPROVED')),
 sent_back TEXT,
 in_force_from TEXT,
 -- The amendment of the terms of Step 11 that it made.
 pack_id TEXT REFERENCES proj_records(id),
 UNIQUE(company_id,reference),
 CHECK((state='APPROVED')=(in_force_from IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bill_type_changes_scope_idx ON bill_type_changes(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_type_changes_project_id_idx ON bill_type_changes(project_id);
CREATE INDEX IF NOT EXISTS bill_type_changes_contract_id_idx ON bill_type_changes(contract_id);
CREATE INDEX IF NOT EXISTS bill_type_changes_file_id_idx ON bill_type_changes(file_id);
CREATE INDEX IF NOT EXISTS bill_type_changes_pack_id_idx ON bill_type_changes(pack_id);
CREATE UNIQUE INDEX IF NOT EXISTS bill_type_changes_open_key ON bill_type_changes(company_id,contract_id) WHERE state IN ('SUBMITTED','RETURNED') AND deleted_at IS NULL;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('BILL_TYPE_CHANGE:1','BILL_TYPE_CHANGE',1,'[{"code":"PM","role":"PM","label":"Project Manager","when":{"field":"makerRole","except":"PM"},"reason":"The Project Manager made the change"},{"code":"PD","role":"PD","label":"Project Director"}]',1,'2027-01-04','migration','2027-01-04','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/bill/types','Client billing',10,'Billing type','bill.home.view','erp.group.commercial','ff.bill.p2226',1,33,'2027-01-04','2027-01-04','migration','migration') ON CONFLICT DO NOTHING;
