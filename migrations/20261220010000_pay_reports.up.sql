CREATE TABLE IF NOT EXISTS pay_runs (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 period TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('PAY_RUN','WAGE_RUN')),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,period,project_id,kind)
);
CREATE INDEX IF NOT EXISTS pay_scope ON pay_runs(project_id,company_id);
CREATE TABLE IF NOT EXISTS pay_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), run_id TEXT NOT NULL REFERENCES pay_runs(id),
 person_id TEXT NOT NULL REFERENCES hr_people(id), gross INTEGER NOT NULL CHECK(gross>=0),
 deductions INTEGER NOT NULL, employer_pf INTEGER NOT NULL, employer_esi INTEGER NOT NULL, employer_other INTEGER NOT NULL,
 payable_milli INTEGER NOT NULL, lop_milli INTEGER NOT NULL, ot_milli INTEGER NOT NULL,
 department TEXT, components TEXT NOT NULL, allocation TEXT NOT NULL, payment_mode TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1, UNIQUE(run_id,person_id)
);
CREATE INDEX IF NOT EXISTS pay_person ON pay_lines(person_id);
CREATE INDEX IF NOT EXISTS pay_company ON pay_lines(company_id);
CREATE TABLE IF NOT EXISTS hr_designation_history (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), person_id TEXT NOT NULL REFERENCES hr_people(id),
 user_id TEXT REFERENCES iam_users(id), effective_on TEXT NOT NULL, designation_code TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,designation_code) REFERENCES iam_designations(company_id,code),
 UNIQUE(person_id,effective_on)
);
CREATE INDEX IF NOT EXISTS hr_history_code ON hr_designation_history(designation_code);
CREATE INDEX IF NOT EXISTS hr_history_company ON hr_designation_history(company_id);
CREATE INDEX IF NOT EXISTS hr_history_user ON hr_designation_history(user_id,effective_on);
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
SELECT 'ff.pay.p2402:' || scope || ':' || target,'ff.pay.p2402',scope,target,enabled,'pay_reports','2026-12-20','migration','2026-12-20','migration'
FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
WHERE true ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
VALUES('/payroll/reports','Payroll',12,'Reports','pay.run.view','folder','ff.pay.p2402',1,20,'2026-12-20','2026-12-20','migration','migration') ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET permission='pay.run.view',flag='ff.pay.p2402' WHERE id='/payroll' AND permission='pay.payroll.create';
