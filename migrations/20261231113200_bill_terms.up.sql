-- The billing terms of a client contract and its clauses (ERP-132). The tables are there since ERP-130.
-- Which prompt answers a clause, and the entry of the control list it stands for.
ALTER TABLE bill_term_clauses ADD COLUMN prompt TEXT;
ALTER TABLE bill_term_clauses ADD COLUMN control_key TEXT;
-- The version of the terms that a bill followed when it went for approval.
ALTER TABLE bill_bills ADD COLUMN terms_id TEXT REFERENCES bill_contract_terms(id);
CREATE INDEX IF NOT EXISTS bill_bills_terms_id_idx ON bill_bills(terms_id);
-- One version that is not approved yet, and one in force, for each contract.
CREATE UNIQUE INDEX IF NOT EXISTS bill_contract_terms_open_key ON bill_contract_terms(company_id,contract_id) WHERE state IN ('DRAFT','SUBMITTED','RETURNED') AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS bill_contract_terms_force_key ON bill_contract_terms(company_id,contract_id) WHERE state='APPROVED' AND deleted_at IS NULL;
-- The Project Manager approves; the Project Director too once a bill followed the terms, or when the Project Manager made the change.
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('BILL_TERMS:1','BILL_TERMS',1,'[{"code":"PM","role":"PM","label":"Project Manager","when":{"field":"makerIsPm","equals":false},"reason":"The Project Manager made the change"},{"code":"PD","role":"PD","label":"Project Director","when":{"any":[{"field":"billed","equals":true},{"field":"makerIsPm","equals":true}]},"reason":"No bill follows these terms yet"}]',1,'2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
