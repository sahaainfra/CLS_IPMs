CREATE TABLE IF NOT EXISTS hr_onboarding (
 id TEXT PRIMARY KEY REFERENCES hr_people(id), company_id TEXT NOT NULL REFERENCES core_companies(id),
 induction INTEGER NOT NULL CHECK(induction IN (0,1)), safety_kit INTEGER NOT NULL CHECK(safety_kit IN (0,1)),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS hr_onboarding_company ON hr_onboarding(company_id);
CREATE TABLE IF NOT EXISTS hr_attendance_rules (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL, project_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('shifts','policies','assignments')),
 name TEXT, starts_at TEXT, ends_at TEXT, break_minutes INTEGER,
 grace_minutes INTEGER, minimum_hours_milli INTEGER,
 person_code TEXT, policy_id TEXT, effective_from TEXT,
 request_key TEXT NOT NULL, creation_input TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(company_id,created_by,request_key), UNIQUE(company_id,project_id,id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 FOREIGN KEY(company_id,project_id,person_code) REFERENCES hr_people(company_id,project_id,code),
 FOREIGN KEY(company_id,project_id,policy_id) REFERENCES hr_attendance_rules(company_id,project_id,id),
 CHECK(kind!='shifts' OR (name IS NOT NULL AND starts_at IS NOT NULL AND ends_at IS NOT NULL AND starts_at<>ends_at AND break_minutes IS NOT NULL AND break_minutes BETWEEN 0 AND 1439)),
 CHECK(kind!='policies' OR (name IS NOT NULL AND grace_minutes IS NOT NULL AND grace_minutes BETWEEN 0 AND 1439 AND minimum_hours_milli IS NOT NULL AND minimum_hours_milli BETWEEN 1 AND 24000)),
 CHECK(kind!='assignments' OR (person_code IS NOT NULL AND policy_id IS NOT NULL AND effective_from IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS hr_rules_project ON hr_attendance_rules(project_id,company_id,kind);
CREATE INDEX IF NOT EXISTS hr_rules_person ON hr_attendance_rules(person_code,company_id,project_id,effective_from);
CREATE INDEX IF NOT EXISTS hr_rules_policy ON hr_attendance_rules(policy_id);
