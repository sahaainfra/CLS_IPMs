-- ERP-140. Guarantees with their dates, and the requests for guarantees, retention and deposit.
-- TERMS: the row follows the terms of the contract (Step 11). REGISTER: Client billing keeps
-- it from the paper of the bank, and a change of the terms leaves it alone.
ALTER TABLE proj_guarantees ADD COLUMN source TEXT NOT NULL DEFAULT 'TERMS';
ALTER TABLE proj_guarantees ADD COLUMN required_by TEXT;
ALTER TABLE proj_guarantees ADD COLUMN file_id TEXT REFERENCES core_files(id);
-- A guarantee that came back leaves the lists (deleted_at) and keeps its day here.
ALTER TABLE proj_guarantees ADD COLUMN returned_on TEXT;
CREATE INDEX IF NOT EXISTS proj_guarantees_file_id_idx ON proj_guarantees(file_id);
UPDATE proj_guarantees SET source='REGISTER' WHERE kind<>'PERFORMANCE';
CREATE TABLE IF NOT EXISTS bill_security_requests (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 contract_id TEXT NOT NULL REFERENCES proj_contracts(id),
 reference TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('RENEW','REDUCE','RETURN','RETENTION','SECURITY')),
 -- The guarantee that the request is about, or the one that we give for a release.
 guarantee_id TEXT REFERENCES proj_guarantees(id),
 part TEXT CHECK(part IN ('COMPLETION','DEFECTS')),
 -- The amount that we ask for: the guarantee after its reduction, or the money to release.
 amount_paise INTEGER CHECK(amount_paise>0),
 until_on TEXT,
 -- The guarantee as it was when the request was made.
 before_json TEXT CHECK(before_json IS NULL OR json_valid(before_json)),
 letter_json TEXT NOT NULL CHECK(json_valid(letter_json)),
 certificate_file_id TEXT REFERENCES core_files(id),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','IN_APPROVAL','APPROVED','SENT','RELEASED','CLOSED','WITHDRAWN')),
 sent_back TEXT,
 sent_on TEXT,
 sent_ref TEXT,
 answered_on TEXT,
 answer_ref TEXT,
 answer_file_id TEXT REFERENCES core_files(id),
 released_paise INTEGER CHECK(released_paise>0),
 UNIQUE(company_id,reference),
 CHECK(released_paise IS NULL OR kind IN ('RETENTION','SECURITY')),
 CHECK(guarantee_id IS NOT NULL OR kind IN ('RETENTION','SECURITY')),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bill_security_requests_scope_idx ON bill_security_requests(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_security_requests_project_id_idx ON bill_security_requests(project_id);
CREATE INDEX IF NOT EXISTS bill_security_requests_contract_id_idx ON bill_security_requests(contract_id);
CREATE INDEX IF NOT EXISTS bill_security_requests_guarantee_id_idx ON bill_security_requests(guarantee_id);
CREATE INDEX IF NOT EXISTS bill_security_requests_certificate_file_id_idx ON bill_security_requests(certificate_file_id);
CREATE INDEX IF NOT EXISTS bill_security_requests_answer_file_id_idx ON bill_security_requests(answer_file_id);
-- One request at a time for a guarantee, and for each kind of money.
CREATE UNIQUE INDEX IF NOT EXISTS bill_security_requests_guarantee_key ON bill_security_requests(company_id,guarantee_id) WHERE kind IN ('RENEW','REDUCE','RETURN') AND state IN ('DRAFT','IN_APPROVAL','APPROVED','SENT') AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS bill_security_requests_money_key ON bill_security_requests(company_id,project_id,kind) WHERE kind IN ('RETENTION','SECURITY') AND state IN ('DRAFT','IN_APPROVAL','APPROVED','SENT') AND deleted_at IS NULL;
-- What the bank charges for a guarantee. Accounts books it from the bank statement.
CREATE TABLE IF NOT EXISTS bill_guarantee_charges (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 guarantee_id TEXT NOT NULL REFERENCES proj_guarantees(id),
 charged_on TEXT NOT NULL,
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
 bank_ref TEXT NOT NULL,
 file_id TEXT REFERENCES core_files(id),
 UNIQUE(company_id,guarantee_id,bank_ref),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bill_guarantee_charges_scope_idx ON bill_guarantee_charges(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_guarantee_charges_project_id_idx ON bill_guarantee_charges(project_id);
CREATE INDEX IF NOT EXISTS bill_guarantee_charges_guarantee_id_idx ON bill_guarantee_charges(guarantee_id);
CREATE INDEX IF NOT EXISTS bill_guarantee_charges_file_id_idx ON bill_guarantee_charges(file_id);
-- A receipt of released money names its release, and no bill.
ALTER TABLE bill_receipts ADD COLUMN release_id TEXT REFERENCES bill_security_requests(id);
CREATE INDEX IF NOT EXISTS bill_receipts_release_id_idx ON bill_receipts(release_id);
-- The Project Manager approves every letter about a guarantee or a release.
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('BILL_GUARANTEE:1','BILL_GUARANTEE',1,'[{"code":"PM","role":"PM","label":"Project Manager"}]',1,'2027-01-05','migration','2027-01-05','migration') ON CONFLICT DO NOTHING;
