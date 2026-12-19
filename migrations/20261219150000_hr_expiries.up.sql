CREATE TABLE IF NOT EXISTS hr_expiries (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 category TEXT NOT NULL CHECK(category IN ('staff','contractor','certificate')),
 person_code TEXT, contractor TEXT, document_name TEXT NOT NULL, expires_on TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 FOREIGN KEY(company_id,project_id,person_code) REFERENCES hr_people(company_id,project_id,code),
 CHECK((category='contractor' AND contractor IS NOT NULL AND person_code IS NULL)
 OR (category<>'contractor' AND person_code IS NOT NULL AND contractor IS NULL))
);
CREATE INDEX IF NOT EXISTS hr_expiries_scope ON hr_expiries(company_id,project_id,expires_on);
CREATE INDEX IF NOT EXISTS hr_expiries_project ON hr_expiries(project_id);
CREATE INDEX IF NOT EXISTS hr_expiries_person ON hr_expiries(person_code);
