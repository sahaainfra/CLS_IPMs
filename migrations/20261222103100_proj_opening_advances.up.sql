CREATE TABLE IF NOT EXISTS bill_advances (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 contract_id TEXT NOT NULL REFERENCES proj_contracts(id), direction TEXT NOT NULL,
 reference TEXT NOT NULL, received_on TEXT NOT NULL, amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
 recovered_paise INTEGER NOT NULL DEFAULT 0 CHECK(recovered_paise BETWEEN 0 AND amount_paise),
 balance_on TEXT NOT NULL CHECK(balance_on>=received_on), activation_id TEXT REFERENCES proj_amendments(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT,
 version INTEGER NOT NULL DEFAULT 1, FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id,reference)
);
CREATE INDEX IF NOT EXISTS bill_advances_project_id_idx ON bill_advances(project_id);
CREATE INDEX IF NOT EXISTS bill_advances_contract_id_idx ON bill_advances(contract_id);
CREATE INDEX IF NOT EXISTS bill_advances_activation_id_idx ON bill_advances(activation_id);
