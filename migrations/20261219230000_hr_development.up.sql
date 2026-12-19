CREATE TABLE IF NOT EXISTS hr_staff_documents (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('profile','letters','course','session','goal','appraisal')),
 person_code TEXT, title TEXT NOT NULL, details TEXT NOT NULL, requested_value TEXT, event_on TEXT,
 course_id TEXT REFERENCES hr_staff_documents(id), mandatory INTEGER CHECK(mandatory IN (0,1)),
 target_milli INTEGER CHECK(target_milli>0), achieved_milli INTEGER CHECK(achieved_milli>=0),
 request_key TEXT NOT NULL, creation_input TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 FOREIGN KEY(company_id,project_id,person_code) REFERENCES hr_people(company_id,project_id,code),
 UNIQUE(company_id,created_by,request_key)
);
CREATE INDEX IF NOT EXISTS hr_documents_project ON hr_staff_documents(project_id,company_id,kind);
CREATE INDEX IF NOT EXISTS hr_documents_person ON hr_staff_documents(person_code,project_id);
CREATE INDEX IF NOT EXISTS hr_documents_course ON hr_staff_documents(course_id);
CREATE TABLE IF NOT EXISTS hr_training_attendance (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 session_id TEXT NOT NULL REFERENCES hr_staff_documents(id), person_code TEXT NOT NULL,
 outcome TEXT NOT NULL CHECK(outcome IN ('Booked','Completed','Absent')), proficiency TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id,person_code) REFERENCES hr_people(company_id,project_id,code),
 UNIQUE(session_id,person_code)
);
CREATE INDEX IF NOT EXISTS hr_training_company ON hr_training_attendance(company_id,project_id);
CREATE INDEX IF NOT EXISTS hr_training_project ON hr_training_attendance(project_id);
CREATE INDEX IF NOT EXISTS hr_training_person ON hr_training_attendance(person_code);
