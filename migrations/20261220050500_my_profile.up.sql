CREATE TABLE IF NOT EXISTS ui_profile_layouts (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 person TEXT,ordering TEXT,hidden TEXT,UNIQUE(company_id,person)
);
CREATE TABLE IF NOT EXISTS ui_reporting_lines (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 project_id TEXT,person TEXT,manager TEXT,UNIQUE(company_id,project_id,person)
);
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
VALUES('ff.ui.p0313:default:*','ff.ui.p0313','default','*',0,'20261220050500_my_profile','2026-12-20','migration','2026-12-20','migration') ON CONFLICT(flag,scope,target) DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
VALUES('ff.ui.p0313:environment:development','ff.ui.p0313','environment','development',1,'20261220050500_my_profile','2026-12-20','migration','2026-12-20','migration') ON CONFLICT(flag,scope,target) DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
VALUES('ff.ui.p0313:environment:test','ff.ui.p0313','environment','test',1,'20261220050500_my_profile','2026-12-20','migration','2026-12-20','migration') ON CONFLICT(flag,scope,target) DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,created_by,updated_at,updated_by)
VALUES('/me','Account',(SELECT min(group_order) FROM ui_navigation_entries WHERE group_name='Account'),'My profile','ui.home.view','work','ff.ui.p0313',1,80,'2026-12-20','migration','2026-12-20','migration') ON CONFLICT(id) DO NOTHING;
CREATE TABLE IF NOT EXISTS ui_profile_records (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 project_id TEXT NOT NULL,person TEXT NOT NULL,kind TEXT CHECK(kind IN ('payslip','custody','asset','meeting')),
 event_on TEXT NOT NULL,title TEXT NOT NULL,record_link TEXT
);
