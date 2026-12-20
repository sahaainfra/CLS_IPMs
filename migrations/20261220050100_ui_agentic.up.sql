CREATE TABLE IF NOT EXISTS ui_agentic_links (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 item_id TEXT NOT NULL, cause_id TEXT NOT NULL, UNIQUE(company_id,item_id,cause_id)
);
CREATE INDEX IF NOT EXISTS ui_agentic_links_scope ON ui_agentic_links(company_id);
CREATE TABLE IF NOT EXISTS ui_agentic_templates (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 designation TEXT NOT NULL,project_id TEXT NOT NULL,title TEXT NOT NULL,frequency TEXT NOT NULL,starts TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ui_agentic_templates_scope ON ui_agentic_templates(company_id);
CREATE TABLE IF NOT EXISTS ui_agentic_dismissals (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 user_id TEXT NOT NULL,suggestion TEXT NOT NULL,reason TEXT NOT NULL, UNIQUE(company_id,user_id,suggestion)
);
CREATE INDEX IF NOT EXISTS ui_agentic_dismissals_scope ON ui_agentic_dismissals(company_id);
CREATE TABLE IF NOT EXISTS ui_options (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL,enabled INTEGER NOT NULL CHECK(enabled IN(0,1)), UNIQUE(company_id,code)
);
CREATE INDEX IF NOT EXISTS ui_options_scope ON ui_options(company_id);
CREATE TABLE IF NOT EXISTS ui_agentic_state (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 item_id TEXT NOT NULL,details TEXT NOT NULL, UNIQUE(company_id,item_id)
);
CREATE INDEX IF NOT EXISTS ui_agentic_state_scope ON ui_agentic_state(company_id);
CREATE TABLE IF NOT EXISTS ui_agentic_history (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 item_id TEXT NOT NULL,action TEXT NOT NULL,remark TEXT NOT NULL,details TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ui_agentic_history_scope ON ui_agentic_history(company_id);
CREATE TABLE IF NOT EXISTS ui_agentic_closes (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 project_id TEXT NOT NULL,user_id TEXT NOT NULL,work_day TEXT NOT NULL,details TEXT NOT NULL, UNIQUE(company_id,project_id,user_id,work_day)
);
CREATE INDEX IF NOT EXISTS ui_agentic_closes_scope ON ui_agentic_closes(company_id);
CREATE TABLE IF NOT EXISTS ui_agentic_views (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 user_id TEXT NOT NULL,settings TEXT NOT NULL, UNIQUE(company_id,user_id)
);
CREATE INDEX IF NOT EXISTS ui_agentic_views_scope ON ui_agentic_views(company_id);
CREATE TABLE IF NOT EXISTS ui_agentic_changes (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL,enabled INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ui_agentic_changes_scope ON ui_agentic_changes(company_id);
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
VALUES('ff.ui.p0312:default:*','ff.ui.p0312','default','*',0,'20261220050100_ui_agentic','2026-12-20','migration','2026-12-20','migration') ON CONFLICT(flag,scope,target) DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
VALUES('ff.ui.p0312:environment:development','ff.ui.p0312','environment','development',1,'20261220050100_ui_agentic','2026-12-20','migration','2026-12-20','migration') ON CONFLICT(flag,scope,target) DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
VALUES('ff.ui.p0312:environment:test','ff.ui.p0312','environment','test',1,'20261220050100_ui_agentic','2026-12-20','migration','2026-12-20','migration') ON CONFLICT(flag,scope,target) DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,created_by,updated_at,updated_by)
VALUES('/agentic','My Work',1,'Agentic Work Management','ui.home.view','work','ff.ui.p0312',1,6,'2026-12-20','migration','2026-12-20','migration') ON CONFLICT(id) DO NOTHING;
