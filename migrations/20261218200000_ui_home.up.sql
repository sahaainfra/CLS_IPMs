CREATE TABLE IF NOT EXISTS ui_work_items (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 user_id TEXT NOT NULL REFERENCES iam_users(id), project_id TEXT NOT NULL,
 module TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('task','expiry','cost')),
 title TEXT NOT NULL, detail TEXT NOT NULL, due TEXT, link TEXT NOT NULL, permission TEXT NOT NULL,
 completed_at TEXT, created_at TEXT NOT NULL, created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS ui_work_person ON ui_work_items(company_id,user_id,project_id,completed_at,due);
CREATE INDEX IF NOT EXISTS ui_work_user ON ui_work_items(user_id);
CREATE INDEX IF NOT EXISTS ui_home_files ON core_files(company_id,created_by,project_id,deleted_at);
CREATE INDEX IF NOT EXISTS ui_home_projects ON core_demo_records(company_id,kind,deleted_at);
CREATE INDEX IF NOT EXISTS ui_home_workflow ON wf_instances(company_id,status,project_id,deleted_at);
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
SELECT 'ff.ui.home:' || scope || ':' || target,'ff.ui.home',scope,target,enabled,
 '20261218200000_ui_home','2026-12-18T20:00:00Z','migration','2026-12-18T20:00:00Z','migration'
FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
WHERE 1=1 ON CONFLICT(flag,scope,target) DO NOTHING;
