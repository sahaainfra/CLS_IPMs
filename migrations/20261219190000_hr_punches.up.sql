CREATE TABLE IF NOT EXISTS hr_punch_profiles (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 user_id TEXT NOT NULL REFERENCES iam_users(id), person_code TEXT NOT NULL,
 selfie INTEGER NOT NULL CHECK(selfie IN (0,1)),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(company_id,project_id,user_id), UNIQUE(company_id,project_id,person_code),
 FOREIGN KEY(company_id,project_id,person_code) REFERENCES hr_people(company_id,project_id,code)
);
CREATE INDEX IF NOT EXISTS hr_profile_person ON hr_punch_profiles(person_code);
CREATE INDEX IF NOT EXISTS hr_profile_project ON hr_punch_profiles(project_id);
CREATE INDEX IF NOT EXISTS hr_profile_user ON hr_punch_profiles(user_id);
CREATE TABLE IF NOT EXISTS hr_punches (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 channel TEXT NOT NULL CHECK(channel IN ('punch','crew-punch','kiosk')), person_code TEXT, crew TEXT, headcount_milli INTEGER,
 work_day TEXT NOT NULL, punched_at TEXT NOT NULL, direction TEXT NOT NULL CHECK(direction IN ('in','out')),
 late INTEGER NOT NULL CHECK(late IN (0,1)), request_key TEXT NOT NULL, creation_input TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 FOREIGN KEY(company_id,project_id,person_code) REFERENCES hr_people(company_id,project_id,code),
 UNIQUE(company_id,created_by,request_key),
 CHECK((channel='crew-punch' AND crew IS NOT NULL AND headcount_milli IS NOT NULL AND headcount_milli>0 AND person_code IS NULL)
 OR (channel<>'crew-punch' AND crew IS NULL AND headcount_milli IS NULL AND person_code IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS hr_punch_day ON hr_punches(project_id,company_id,work_day);
CREATE INDEX IF NOT EXISTS hr_punch_person ON hr_punches(person_code,company_id,project_id,work_day);
