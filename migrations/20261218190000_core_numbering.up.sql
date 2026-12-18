CREATE TABLE IF NOT EXISTS core_number_series (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 series TEXT NOT NULL, prefix TEXT NOT NULL, format TEXT NOT NULL,
 next_no INTEGER NOT NULL CHECK(next_no>0), padding INTEGER NOT NULL CHECK(padding BETWEEN 1 AND 12),
 reset TEXT NOT NULL CHECK(reset IN ('NEVER','YEARLY')), create_permission TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(company_id,series), UNIQUE(company_id,prefix)
);
CREATE TABLE IF NOT EXISTS core_number_counters (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 series_id TEXT NOT NULL REFERENCES core_number_series(id),
 project_scope TEXT NOT NULL, fy_scope TEXT NOT NULL, next_no INTEGER NOT NULL CHECK(next_no>0),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(company_id,series_id,project_scope,fy_scope)
);
CREATE INDEX IF NOT EXISTS core_counter_series ON core_number_counters(series_id);
CREATE TABLE IF NOT EXISTS core_number_issues (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 counter_id TEXT NOT NULL REFERENCES core_number_counters(id), series_id TEXT NOT NULL REFERENCES core_number_series(id),
 project_id TEXT, fy TEXT NOT NULL, sequence_no INTEGER NOT NULL, number TEXT NOT NULL, request_key TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(company_id,number), UNIQUE(counter_id,sequence_no), UNIQUE(company_id,series_id,created_by,request_key)
);
CREATE INDEX IF NOT EXISTS core_issues_series ON core_number_issues(series_id);
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
SELECT 'ff.core.numbering:' || scope || ':' || target,'ff.core.numbering',scope,target,enabled,
 '20261218190000_core_numbering','2026-12-18T19:00:00Z','migration','2026-12-18T19:00:00Z','migration'
FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
WHERE 1=1 ON CONFLICT(flag,scope,target) DO NOTHING;
