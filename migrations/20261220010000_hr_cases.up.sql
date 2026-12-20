CREATE TABLE IF NOT EXISTS hr_cases (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('policy','exit','grievance','discipline')), person_code TEXT,
 title TEXT NOT NULL, details TEXT NOT NULL, event_on TEXT NOT NULL, response TEXT,
 state TEXT NOT NULL CHECK(state IN ('Active','Draft','Open','Resolved','Issued','Responded','Cleared')),
 request_key TEXT NOT NULL, creation_input TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 FOREIGN KEY(company_id,project_id,person_code) REFERENCES hr_people(company_id,project_id,code),
 CHECK((kind='policy' AND person_code IS NULL) OR (kind<>'policy' AND person_code IS NOT NULL)),
 UNIQUE(company_id,created_by,request_key)
);
CREATE INDEX IF NOT EXISTS hr_cases_project ON hr_cases(project_id,company_id,kind,state);
CREATE INDEX IF NOT EXISTS hr_cases_staff ON hr_cases(person_code,project_id);
UPDATE ui_navigation_entries SET permission='hr.expense.review' WHERE id='/expenses/approvals' AND permission='hr.employee.view' AND company_id IS NULL;
UPDATE ui_navigation_entries SET permission='hr.expense.analyse' WHERE id='/expenses/analysis' AND permission='hr.employee.view' AND company_id IS NULL;
UPDATE ui_navigation_entries SET permission='hr.self.request' WHERE id='/exit/resign' AND permission='hr.employee.view' AND company_id IS NULL;
UPDATE ui_navigation_entries SET permission='hr.cases.manage' WHERE id='/exit/separations' AND permission='hr.employee.view' AND company_id IS NULL;
UPDATE ui_navigation_entries SET permission='hr.cases.manage' WHERE id='/exit/separation' AND permission='hr.employee.view' AND company_id IS NULL;
UPDATE ui_navigation_entries SET permission='hr.self.request' WHERE id='/exit/clearances' AND permission='hr.employee.view' AND company_id IS NULL;
UPDATE ui_navigation_entries SET permission='hr.self.request' WHERE id='/grievances' AND permission='hr.employee.view' AND company_id IS NULL;
UPDATE ui_navigation_entries SET permission='hr.self.request' WHERE id='/grievances/new' AND permission='hr.employee.view' AND company_id IS NULL;
UPDATE ui_navigation_entries SET permission='hr.self.request' WHERE id='/grievances/grievance' AND permission='hr.employee.view' AND company_id IS NULL;
UPDATE ui_navigation_entries SET permission='hr.cases.manage' WHERE id='/disciplinary' AND permission='hr.employee.view' AND company_id IS NULL;
UPDATE ui_navigation_entries SET permission='hr.self.request' WHERE id='/disciplinary/mine' AND permission='hr.employee.view' AND company_id IS NULL;
