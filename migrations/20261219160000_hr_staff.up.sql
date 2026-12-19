CREATE TABLE IF NOT EXISTS hr_employee_profiles (
 id TEXT PRIMARY KEY REFERENCES hr_people(id), company_id TEXT NOT NULL REFERENCES core_companies(id),
 joined_on TEXT, address_proof TEXT NOT NULL CHECK(address_proof IN ('Missing','Pending','Verified')),
 photo TEXT NOT NULL CHECK(photo IN ('Missing','Pending','Verified')),
 bank_account TEXT NOT NULL CHECK(bank_account IN ('Missing','Pending','Verified')),
 request_key TEXT, creation_input TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(company_id,created_by,request_key)
);
CREATE TABLE IF NOT EXISTS hr_requisitions (
 id TEXT PRIMARY KEY REFERENCES hr_work(id), company_id TEXT NOT NULL REFERENCES core_companies(id),
 positions_milli INTEGER NOT NULL CHECK(positions_milli>0 AND positions_milli%1000=0),
 urgent INTEGER NOT NULL CHECK(urgent IN (0,1)), justification TEXT NOT NULL,
 request_key TEXT, creation_input TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(company_id,created_by,request_key)
);
