CREATE TABLE IF NOT EXISTS hr_wages (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 trade TEXT NOT NULL, skill TEXT NOT NULL, effective_on TEXT NOT NULL,
 daily_paise INTEGER NOT NULL, minimum_paise INTEGER NOT NULL CHECK(minimum_paise>0 AND daily_paise>=minimum_paise),
 request_key TEXT NOT NULL, creation_input TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,created_by,request_key)
);
CREATE INDEX IF NOT EXISTS hr_wages_project ON hr_wages(project_id,company_id,trade,effective_on);
