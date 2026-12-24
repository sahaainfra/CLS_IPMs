-- ERP-018: the pay of a new member of staff and every later change of pay.
-- A person with no JOINING row was on the rolls before this and stays approved.
CREATE TABLE IF NOT EXISTS hr_staff_pay (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 person_id TEXT NOT NULL REFERENCES hr_people(id), project_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('JOINING','PAY_CHANGE')),
 gross_paise INTEGER CHECK(gross_paise>0), parts TEXT NOT NULL DEFAULT '[]', effective_on TEXT, reason TEXT,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','WITHDRAWN','REJECTED','APPROVED')),
 approved_at TEXT
);
CREATE INDEX IF NOT EXISTS hr_staff_pay_person ON hr_staff_pay(company_id,person_id,kind);
CREATE INDEX IF NOT EXISTS hr_staff_pay_project ON hr_staff_pay(company_id,project_id,kind);
CREATE UNIQUE INDEX IF NOT EXISTS hr_staff_pay_open ON hr_staff_pay(person_id,kind) WHERE state IN ('DRAFT','SUBMITTED','RETURNED') AND deleted_at IS NULL;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES('HR_JOINING:1','HR_JOINING',1,'[{"code": "HRMGR", "role": "HRMGR", "label": "HR check", "when": {"field": "makerRole", "except": "HRMGR"}, "reason": "HR Manager made the entry"}, {"code": "MANAGEMENT", "role": "DIR,PD,CFO", "label": "Management"}]',1,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
-- The HR and Payroll Officer enters new staff too.
UPDATE core_number_series SET create_permission='hr.joining.create' WHERE series='EMP' AND create_permission='hr.employee.create';
UPDATE ui_navigation_entries SET permission='hr.joining.create' WHERE id='/hr/employees/new' AND permission='hr.employee.create';
