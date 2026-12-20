CREATE TABLE IF NOT EXISTS hr_personnel_entries (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('feedback','kpi','claim','travel','advance')),
 person_code TEXT, number TEXT, title TEXT NOT NULL, details TEXT NOT NULL,
 event_on TEXT, until_on TEXT, amount_paise BIGINT, cycle TEXT,
 request_key TEXT NOT NULL, creation_input TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 FOREIGN KEY(company_id,project_id,person_code) REFERENCES hr_people(company_id,project_id,code),
 UNIQUE(company_id,created_by,request_key), UNIQUE(company_id,number),
 CHECK((kind='kpi' AND cycle IS NOT NULL AND cycle IN ('Monthly','Quarterly','Annual') AND person_code IS NULL AND event_on IS NULL)
    OR (kind<>'kpi' AND person_code IS NOT NULL AND event_on IS NOT NULL AND cycle IS NULL)),
 CHECK((kind IN ('claim','advance') AND amount_paise IS NOT NULL AND amount_paise>0)
    OR (kind NOT IN ('claim','advance') AND amount_paise IS NULL)),
 CHECK((kind='travel' AND until_on IS NOT NULL AND until_on>=event_on) OR (kind<>'travel' AND until_on IS NULL))
);
CREATE INDEX IF NOT EXISTS hr_entries_project ON hr_personnel_entries(project_id,company_id,kind,created_by);
CREATE INDEX IF NOT EXISTS hr_entries_person ON hr_personnel_entries(person_code,project_id);
