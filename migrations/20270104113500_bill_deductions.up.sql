-- ERP-135. Deductions and recoveries of the client bill, filled in by the server.
-- An instalment of the mobilisation advance that Accounts enters from the bank statement.
-- It waits here for the Accounts Manager; its yes makes the row of bill_advances.
CREATE TABLE IF NOT EXISTS bill_advance_receipts (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 contract_id TEXT NOT NULL REFERENCES proj_contracts(id),
 reference TEXT NOT NULL,
 received_on TEXT NOT NULL,
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
 bank_ref TEXT NOT NULL,
 guarantee_id TEXT REFERENCES proj_guarantees(id),
 advice_file_id TEXT REFERENCES core_files(id),
 advance_id TEXT REFERENCES bill_advances(id),
 state TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK(state IN ('SUBMITTED','APPROVED','RETURNED','WITHDRAWN')),
 sent_back TEXT,
 UNIQUE(company_id,project_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bill_advance_receipts_scope_idx ON bill_advance_receipts(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_advance_receipts_project_id_idx ON bill_advance_receipts(project_id);
CREATE INDEX IF NOT EXISTS bill_advance_receipts_contract_id_idx ON bill_advance_receipts(contract_id);
CREATE INDEX IF NOT EXISTS bill_advance_receipts_guarantee_id_idx ON bill_advance_receipts(guarantee_id);
CREATE INDEX IF NOT EXISTS bill_advance_receipts_advice_file_id_idx ON bill_advance_receipts(advice_file_id);
CREATE INDEX IF NOT EXISTS bill_advance_receipts_advance_id_idx ON bill_advance_receipts(advance_id);
CREATE UNIQUE INDEX IF NOT EXISTS bill_advance_receipts_bank_key ON bill_advance_receipts(company_id,bank_ref) WHERE state IN ('SUBMITTED','APPROVED') AND deleted_at IS NULL;
-- A deduction of the client: the safety penalty behind it (Step 21), who levied it and by
-- which order, the extension of time that was asked (Step 13), and the days of our own
-- hindrance register on the day it was entered (Step 19).
ALTER TABLE bill_client_deductions ADD COLUMN penalty_id TEXT REFERENCES hse_client_penalties(id);
ALTER TABLE bill_client_deductions ADD COLUMN levied_by TEXT;
ALTER TABLE bill_client_deductions ADD COLUMN order_no TEXT;
ALTER TABLE bill_client_deductions ADD COLUMN extension_id TEXT REFERENCES plan_documents(id);
ALTER TABLE bill_client_deductions ADD COLUMN hindrance_json TEXT CHECK(hindrance_json IS NULL OR json_valid(hindrance_json));
CREATE INDEX IF NOT EXISTS bill_client_deductions_extension_id_idx ON bill_client_deductions(extension_id);
CREATE INDEX IF NOT EXISTS bill_client_deductions_penalty_id_idx ON bill_client_deductions(penalty_id);
-- One that was entered by the number of the penalty is that penalty.
UPDATE bill_client_deductions SET penalty_id=(SELECT p.id FROM hse_client_penalties p WHERE p.company_id=bill_client_deductions.company_id AND p.project_id=bill_client_deductions.project_id AND p.reference=bill_client_deductions.source_no AND p.deleted_at IS NULL)
 WHERE kind='SAFETY_PENALTY' AND source_no IS NOT NULL AND deleted_at IS NULL AND id=(SELECT min(d.id) FROM bill_client_deductions d WHERE d.company_id=bill_client_deductions.company_id AND d.project_id=bill_client_deductions.project_id AND d.source_no=bill_client_deductions.source_no AND d.kind='SAFETY_PENALTY' AND d.deleted_at IS NULL);
CREATE UNIQUE INDEX IF NOT EXISTS bill_client_deductions_penalty_key ON bill_client_deductions(company_id,penalty_id) WHERE penalty_id IS NOT NULL AND state<>'CLOSED' AND deleted_at IS NULL;
-- When we asked for withheld money, and with which letter.
ALTER TABLE bill_withheld ADD COLUMN asked_on TEXT;
ALTER TABLE bill_withheld ADD COLUMN asked_ref TEXT;
-- The Accounts Manager approves an advance as every receipt. The Project Manager decides
-- what we do about a deduction of the client.
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('BILL_ADVANCE:1','BILL_ADVANCE',1,'[{"code":"ACCMGR","role":"ACCMGR","label":"Accounts Manager"}]',1,'2027-01-04','migration','2027-01-04','migration'),
('BILL_DEDUCTION:1','BILL_DEDUCTION',1,'[{"code":"PM","role":"PM","label":"Project Manager"}]',1,'2027-01-04','migration','2027-01-04','migration') ON CONFLICT DO NOTHING;
