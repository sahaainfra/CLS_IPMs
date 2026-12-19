CREATE TABLE IF NOT EXISTS hr_leave_rules (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 name TEXT NOT NULL, effective_year INTEGER NOT NULL, entitlement_milli INTEGER NOT NULL CHECK(entitlement_milli>0),
 cap_milli INTEGER NOT NULL CHECK(cap_milli BETWEEN 0 AND entitlement_milli),
 request_key TEXT NOT NULL, creation_input TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(company_id,created_by,request_key),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS hr_leave_rule_project ON hr_leave_rules(project_id,company_id,effective_year);
CREATE TABLE IF NOT EXISTS hr_leave_closures (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 leave_year INTEGER NOT NULL, request_key TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(company_id,created_by,request_key),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS hr_leave_close_project ON hr_leave_closures(project_id,company_id,leave_year);
CREATE TABLE IF NOT EXISTS hr_leave_carry (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 closure_id TEXT NOT NULL REFERENCES hr_leave_closures(id), rule_id TEXT NOT NULL REFERENCES hr_leave_rules(id),
 person_code TEXT NOT NULL, opening_milli INTEGER NOT NULL, used_milli INTEGER NOT NULL, carry_milli INTEGER NOT NULL CHECK(carry_milli>=0),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(closure_id,rule_id,person_code),
 FOREIGN KEY(company_id,project_id,person_code) REFERENCES hr_people(company_id,project_id,code)
);
CREATE INDEX IF NOT EXISTS hr_leave_carry_project ON hr_leave_carry(project_id,company_id);
CREATE INDEX IF NOT EXISTS hr_leave_carry_person ON hr_leave_carry(person_code);
CREATE INDEX IF NOT EXISTS hr_leave_carry_rule ON hr_leave_carry(rule_id);
CREATE INDEX IF NOT EXISTS hr_leave_carry_company ON hr_leave_carry(company_id,project_id,person_code);
