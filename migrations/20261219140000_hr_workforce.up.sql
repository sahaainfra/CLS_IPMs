CREATE TABLE IF NOT EXISTS hr_people (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 code TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('Staff','Own workers','Subcontract')),
 designation_code TEXT, trade TEXT, id_proof TEXT NOT NULL CHECK(id_proof IN ('Verified','Missing','Pending')),
 gang TEXT, created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 FOREIGN KEY(company_id,designation_code) REFERENCES iam_designations(company_id,code),
 UNIQUE(company_id,project_id,code),
 CHECK((kind='Staff' AND trade IS NULL) OR (kind<>'Staff' AND designation_code IS NULL AND trade IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS hr_people_project ON hr_people(project_id);
CREATE INDEX IF NOT EXISTS hr_people_designation ON hr_people(designation_code,company_id);
CREATE TABLE IF NOT EXISTS hr_attendance (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 person_code TEXT NOT NULL, work_day TEXT NOT NULL, present INTEGER NOT NULL CHECK(present IN (0,1)),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id,person_code) REFERENCES hr_people(company_id,project_id,code),
 UNIQUE(company_id,project_id,person_code,work_day)
);
CREATE INDEX IF NOT EXISTS hr_attendance_person ON hr_attendance(person_code);
CREATE INDEX IF NOT EXISTS hr_attendance_day ON hr_attendance(project_id,company_id,work_day);
CREATE TABLE IF NOT EXISTS hr_work (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 code TEXT NOT NULL, number TEXT NOT NULL, title TEXT NOT NULL, reference TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('onboarding','leave','induction','proof','designation','hiring')),
 due_on TEXT NOT NULL, owner_code TEXT NOT NULL, subject_code TEXT, start_on TEXT, end_on TEXT,
 quantity_milli INTEGER CHECK(quantity_milli>0), candidate_count INTEGER CHECK(candidate_count>=0),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id,owner_code) REFERENCES hr_people(company_id,project_id,code),
 FOREIGN KEY(company_id,project_id,subject_code) REFERENCES hr_people(company_id,project_id,code),
 UNIQUE(company_id,code), UNIQUE(company_id,number),
 CHECK(kind NOT IN ('onboarding','leave') OR subject_code IS NOT NULL),
 CHECK(kind<>'leave' OR (start_on IS NOT NULL AND end_on IS NOT NULL AND start_on<=end_on)),
 CHECK(kind<>'hiring' OR candidate_count IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS hr_work_owner ON hr_work(owner_code,company_id,project_id);
CREATE INDEX IF NOT EXISTS hr_work_subject ON hr_work(subject_code,company_id,project_id);
CREATE INDEX IF NOT EXISTS hr_work_due ON hr_work(project_id,due_on);
INSERT INTO wf_definitions(id,created_at,updated_at,created_by,updated_by,chain,revision,active,steps)
VALUES ('HR_WORK:1','2026-12-19T14:00:00Z','2026-12-19T14:00:00Z','migration','migration','HR_WORK',1,1,
'[{"code":"PM","role":"PM","label":"Manager"},{"code":"HRMGR","role":"HRMGR","label":"HR"}]')
ON CONFLICT(id) DO NOTHING;
