CREATE TABLE IF NOT EXISTS core_financial_years (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL, project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  year_code TEXT NOT NULL, starts_on TEXT NOT NULL, ends_on TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('Open','Closed')), CHECK(starts_on < ends_on),
 UNIQUE(company_id,project_id,year_code),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS core_financial_years_project ON core_financial_years(project_id,company_id);
CREATE TABLE IF NOT EXISTS core_setup_records (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL, project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  code TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('calendar','series','gst')),
 title TEXT NOT NULL, reference TEXT NOT NULL, due_on TEXT NOT NULL,
 calendar_step TEXT CHECK(calendar_step IN ('Draft','Checked')),
 owner_id TEXT NOT NULL REFERENCES iam_users(id),
 calendar_year INTEGER, working_days INTEGER CHECK(working_days BETWEEN 1 AND 7),
 shift_name TEXT, CHECK((kind='calendar')=(calendar_year IS NOT NULL)),
 UNIQUE(company_id,project_id,code), UNIQUE(company_id,project_id,id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS core_setup_records_project ON core_setup_records(project_id,company_id);
CREATE TABLE IF NOT EXISTS core_project_series (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL, project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  series_id TEXT NOT NULL REFERENCES core_number_series(id),
 year_code TEXT NOT NULL, record_id TEXT, project_prefix TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id,year_code) REFERENCES core_financial_years(company_id,project_id,year_code),
 FOREIGN KEY(company_id,project_id,record_id) REFERENCES core_setup_records(company_id,project_id,id),
 UNIQUE(company_id,project_id,year_code,series_id), UNIQUE(record_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS core_project_series_project ON core_project_series(project_id,company_id);
CREATE TABLE IF NOT EXISTS core_holidays (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL, project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  calendar_id TEXT NOT NULL, holiday_on TEXT NOT NULL, name TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id,calendar_id) REFERENCES core_setup_records(company_id,project_id,id),
 UNIQUE(company_id,project_id,calendar_id,holiday_on),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS core_holidays_project ON core_holidays(project_id,company_id);
CREATE TABLE IF NOT EXISTS core_gst_items (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL, project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  record_id TEXT NOT NULL, item_code TEXT NOT NULL, place_of_supply TEXT,
 FOREIGN KEY(company_id,project_id,record_id) REFERENCES core_setup_records(company_id,project_id,id),
 UNIQUE(company_id,project_id,record_id,item_code),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS core_gst_items_project ON core_gst_items(project_id,company_id);
CREATE INDEX IF NOT EXISTS core_setup_owner ON core_setup_records(owner_id);
CREATE INDEX IF NOT EXISTS core_series_definition ON core_project_series(series_id);
CREATE INDEX IF NOT EXISTS core_series_year ON core_project_series(year_code);
CREATE INDEX IF NOT EXISTS core_holiday_calendar ON core_holidays(calendar_id);
CREATE INDEX IF NOT EXISTS core_gst_record ON core_gst_items(record_id);
INSERT INTO wf_definitions(id,created_at,updated_at,created_by,updated_by,chain,revision,active,steps)
VALUES ('CORE_SERIES:1','2026-12-19T05:00:00Z','2026-12-19T05:00:00Z','migration','migration','CORE_SERIES',1,1,'[{"code":"SYSADM","role":"SYSADM","label":"System Administrator"}]')
ON CONFLICT(id) DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
SELECT 'ff.core.setup:' || scope || ':' || target,'ff.core.setup',scope,target,enabled,
 '20261219050000_core_setup','2026-12-19T05:00:00Z','migration','2026-12-19T05:00:00Z','migration'
FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
WHERE 1=1 ON CONFLICT(flag,scope,target) DO NOTHING;
