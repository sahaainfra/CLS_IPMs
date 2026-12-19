CREATE TABLE IF NOT EXISTS hr_requests (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('regularisation','overtime','leave')), number TEXT NOT NULL,
 person_code TEXT NOT NULL, start_on TEXT NOT NULL, end_on TEXT NOT NULL, reason TEXT NOT NULL,
 corrected_in TEXT, corrected_out TEXT, hours_milli INTEGER, leave_type TEXT,
 request_key TEXT NOT NULL, creation_input TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(company_id,created_by,request_key), UNIQUE(company_id,number),
 FOREIGN KEY(company_id,project_id,person_code) REFERENCES hr_people(company_id,project_id,code),
 CHECK(start_on<=end_on), CHECK(kind='leave' OR start_on=end_on),
 CHECK((kind='regularisation' AND corrected_in IS NOT NULL AND corrected_out IS NOT NULL AND corrected_in<>corrected_out)
 OR (kind='overtime' AND hours_milli IS NOT NULL AND hours_milli BETWEEN 1 AND 24000)
 OR (kind='leave' AND leave_type IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS hr_request_period ON hr_requests(project_id,company_id,start_on,end_on);
CREATE INDEX IF NOT EXISTS hr_request_person ON hr_requests(person_code,company_id,project_id);
CREATE TABLE IF NOT EXISTS hr_period_events (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 period TEXT NOT NULL, locked INTEGER NOT NULL CHECK(locked IN (0,1)), request_key TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(company_id,created_by,request_key), UNIQUE(company_id,project_id,period,version),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS hr_period_project ON hr_period_events(project_id,company_id,period);
