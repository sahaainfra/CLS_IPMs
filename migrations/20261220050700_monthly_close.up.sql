CREATE TABLE IF NOT EXISTS mis_periods (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 period TEXT,dept_due TEXT,final_due TEXT,state TEXT,UNIQUE(company_id,period)
);
CREATE TABLE IF NOT EXISTS mis_close_items (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 period TEXT,department TEXT,module TEXT,code TEXT,title TEXT,project_id TEXT,owner TEXT,superior TEXT,state TEXT,checks TEXT,UNIQUE(company_id,period,code,project_id)
);
CREATE TABLE IF NOT EXISTS mis_submissions (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 period TEXT,department TEXT,project_id TEXT,reasons TEXT,figures TEXT
);
CREATE TABLE IF NOT EXISTS mis_escalations (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 item_id TEXT,recipient TEXT,stage TEXT,read_at TEXT,delivery TEXT,UNIQUE(item_id,recipient,stage)
);
CREATE TABLE IF NOT EXISTS mis_snapshots (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 item_id TEXT,stage TEXT,figures TEXT,hash TEXT,UNIQUE(item_id,stage)
);
CREATE TABLE IF NOT EXISTS mis_adjustments (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 period TEXT,item_id TEXT,reason TEXT,record TEXT,old_figures TEXT,new_figures TEXT,state TEXT
);
CREATE TABLE IF NOT EXISTS mis_defaults (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 code TEXT UNIQUE,setting TEXT
);
INSERT OR IGNORE INTO mis_defaults(id,code,setting,created_at,created_by,updated_at,updated_by) VALUES('mis.close.dept_day','mis.close.dept_day','5','2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO mis_defaults(id,code,setting,created_at,created_by,updated_at,updated_by) VALUES('mis.close.final_day','mis.close.final_day','7','2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO mis_defaults(id,code,setting,created_at,created_by,updated_at,updated_by) VALUES('mis.close.holiday_rule','mis.close.holiday_rule','previous','2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO mis_defaults(id,code,setting,created_at,created_by,updated_at,updated_by) VALUES('mis.close.reminders','mis.close.reminders','3,4','2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO mis_defaults(id,code,setting,created_at,created_by,updated_at,updated_by) VALUES('mis.close.escalate_day','mis.close.escalate_day','6','2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO mis_defaults(id,code,setting,created_at,created_by,updated_at,updated_by) VALUES('mis.close.director_day','mis.close.director_day','7','2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES('MIS_PROJECT:1','MIS_PROJECT',1,'[{"code": "PAY", "role": "PAY", "label": "Department in-charge"}, {"code": "HRMGR", "role": "HRMGR", "label": "Department head"}, {"code": "PM", "role": "PM", "label": "Project Manager"}]',1,'2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES('MIS_COMPANY:1','MIS_COMPANY',1,'[{"code": "HRMGR", "role": "HRMGR", "label": "Department head"}, {"code": "DIR", "role": "DIR", "label": "Director"}]',1,'2026-12-20','migration','2026-12-20','migration');
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
VALUES('ff.core.p0104:default:*','ff.core.p0104','default','*',0,'20261220050700_monthly_close','2026-12-20','migration','2026-12-20','migration') ON CONFLICT(flag,scope,target) DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
VALUES('ff.core.p0104:environment:development','ff.core.p0104','environment','development',1,'20261220050700_monthly_close','2026-12-20','migration','2026-12-20','migration') ON CONFLICT(flag,scope,target) DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
VALUES('ff.core.p0104:environment:test','ff.core.p0104','environment','test',1,'20261220050700_monthly_close','2026-12-20','migration','2026-12-20','migration') ON CONFLICT(flag,scope,target) DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,created_by,updated_at,updated_by)
VALUES('/mis-close','Reports',(SELECT min(group_order) FROM ui_navigation_entries WHERE group_name='Reports'),'MIS close','core.misclose.view','work','ff.core.p0104',1,80,'2026-12-20','migration','2026-12-20','migration') ON CONFLICT(id) DO NOTHING;
