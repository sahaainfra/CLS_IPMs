CREATE TABLE IF NOT EXISTS pay_periods (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 period_month TEXT NOT NULL, payroll_paise INTEGER NOT NULL CHECK(payroll_paise>=0),
 attendance_gaps INTEGER NOT NULL CHECK(attendance_gaps>=0), missing_accounts INTEGER NOT NULL CHECK(missing_accounts>=0),
 statutory_paise INTEGER NOT NULL CHECK(statutory_paise>=0), statutory_due TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,
 deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id,period_month), UNIQUE(company_id,id)
);
CREATE INDEX IF NOT EXISTS pay_period_project ON pay_periods(project_id);
CREATE TABLE IF NOT EXISTS pay_items (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), period_id TEXT NOT NULL,
 code TEXT NOT NULL, number TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('wages','salary','overtime','cash','statutory')),
 title TEXT NOT NULL, reference TEXT NOT NULL, headcount INTEGER CHECK(headcount>0),
 hours_milli INTEGER CHECK(hours_milli>0), amount_paise INTEGER CHECK(amount_paise>=0),
 state TEXT NOT NULL, step TEXT NOT NULL, due_on TEXT NOT NULL, owner_id TEXT NOT NULL REFERENCES iam_users(id),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,
 deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,period_id) REFERENCES pay_periods(company_id,id),
 UNIQUE(company_id,code), UNIQUE(company_id,number)
);
CREATE INDEX IF NOT EXISTS pay_item_period ON pay_items(period_id);
CREATE INDEX IF NOT EXISTS pay_item_owner ON pay_items(owner_id);
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
SELECT 'ff.pay.p0801:' || scope || ':' || target,'ff.pay.p0801',scope,target,enabled,
 '20261220040000_pay_register','2026-12-20','migration','2026-12-20','migration'
FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
WHERE 1=1 ON CONFLICT(flag,scope,target) DO NOTHING;
