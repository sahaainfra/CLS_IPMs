CREATE TABLE IF NOT EXISTS hr_candidates (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  project_id TEXT NOT NULL, name TEXT NOT NULL, designation TEXT NOT NULL,
  experience_milli INTEGER NOT NULL CHECK(experience_milli BETWEEN 0 AND 80000),
  stage TEXT NOT NULL CHECK(stage IN ('Screening','Interview','Selected','Declined')),
  requisition_id TEXT REFERENCES hr_work(id),
  request_key TEXT NOT NULL, creation_input TEXT NOT NULL,
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
  deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
  UNIQUE(company_id,created_by,request_key), UNIQUE(company_id,project_id,id)
);
CREATE INDEX IF NOT EXISTS hr_candidates_req ON hr_candidates(requisition_id);
CREATE TABLE IF NOT EXISTS hr_offers (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL, project_id TEXT NOT NULL,
  candidate_id TEXT NOT NULL UNIQUE, annual_pay_paise INTEGER NOT NULL CHECK(annual_pay_paise>0),
  joining_on TEXT NOT NULL, request_key TEXT NOT NULL, creation_input TEXT NOT NULL,
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
  deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY(company_id,project_id,candidate_id) REFERENCES hr_candidates(company_id,project_id,id),
  UNIQUE(company_id,created_by,request_key)
);
