ALTER TABLE iam_access_requests ADD COLUMN kind_detail TEXT;
ALTER TABLE iam_access_requests ADD COLUMN details TEXT;
ALTER TABLE iam_access_requests ADD COLUMN state TEXT;
ALTER TABLE iam_access_requests ADD COLUMN evidence TEXT;
ALTER TABLE iam_access_requests ADD COLUMN fulfilled_by TEXT;
ALTER TABLE iam_access_requests ADD COLUMN source_ref TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS iam_it_source ON iam_access_requests(company_id,source_ref);
ALTER TABLE iam_users ADD COLUMN requisition_id TEXT;
ALTER TABLE iam_users ADD COLUMN staff_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS iam_staff_link ON iam_users(company_id,staff_id);
ALTER TABLE iam_assignments ADD COLUMN expires_on TEXT;
ALTER TABLE iam_assignments ADD COLUMN requisition_id TEXT;
ALTER TABLE iam_assignments ADD COLUMN site_code TEXT;
CREATE TABLE IF NOT EXISTS ops_backup_schedules (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 cadence TEXT NOT NULL, settings TEXT NOT NULL, target TEXT, UNIQUE(company_id,cadence)
);
CREATE TABLE IF NOT EXISTS ops_backups (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 cadence TEXT, period TEXT, request_key TEXT, reason TEXT, target TEXT, state TEXT, bytes INTEGER, digest TEXT, summary TEXT, failure TEXT, purged_at TEXT, UNIQUE(company_id,created_by,request_key)
);
CREATE TABLE IF NOT EXISTS ops_backup_checks (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 backup_id TEXT, operation TEXT, state TEXT, result TEXT, quarter TEXT
);
CREATE TABLE IF NOT EXISTS ops_restore_requests (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 backup_id TEXT, project_id TEXT, operation TEXT, reason TEXT, state TEXT, used_at TEXT
);
CREATE TABLE IF NOT EXISTS iam_transfer_events (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 user_id TEXT,project_id TEXT,last_day TEXT,destination TEXT,UNIQUE(company_id,user_id,project_id,last_day)
);
INSERT OR IGNORE INTO iam_roles(id,designation,scope,created_at,created_by,updated_at,updated_by) VALUES('ITADMIN','IT Admin','standard','2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO iam_roles(id,designation,scope,created_at,created_by,updated_at,updated_by) VALUES('SUPERADMIN','Super Admin','standard','2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO ops_backup_schedules(id,cadence,settings,created_at,created_by,updated_at,updated_by) VALUES('default:monthly','monthly','{"monthly_day": 1, "time": "02:00", "monthly_keep": 12, "escalate_time": "08:00"}','2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO ops_backup_schedules(id,cadence,settings,created_at,created_by,updated_at,updated_by) VALUES('default:weekly','weekly','{"weekly_day": 0, "weekly_keep": 8}','2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO ops_backup_schedules(id,cadence,settings,created_at,created_by,updated_at,updated_by) VALUES('default:daily','daily','{"daily_keep": 7}','2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO ops_backup_schedules(id,cadence,settings,created_at,created_by,updated_at,updated_by) VALUES('default:manual','manual','{"manual_keep": 12}','2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO ops_backup_schedules(id,cadence,settings,created_at,created_by,updated_at,updated_by) VALUES('default:mis','mis','{"mis_keep": 12}','2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES('IT_REQUISITION:1','IT_REQUISITION',1,'[{"code": "HRMGR", "role": "HRMGR", "label": "Department head", "when": {"field": "makerRole", "except": "HRMGR"}}, {"code": "COMMGR", "role": "COMMGR", "label": "Department head", "when": {"field": "makerRole", "equals": "HRMGR"}}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "reasonType", "except": "director"}}, {"code": "DIR", "role": "DIR", "label": "Director", "when": {"field": "reasonType", "equals": "director"}}]',1,'2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES('OPS_RESTORE:1','OPS_RESTORE',1,'[{"code": "SUPERADMIN", "role": "SUPERADMIN", "label": "Super Admin"}, {"code": "DIR", "role": "DIR", "label": "Director"}]',1,'2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES('OPS_DOWNLOAD:1','OPS_DOWNLOAD',1,'[{"code": "SUPERADMIN", "role": "SUPERADMIN", "label": "Super Admin"}]',1,'2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES('OPS_POLICY:1','OPS_POLICY',1,'[{"code": "DIR", "role": "DIR", "label": "Director"}]',1,'2026-12-20','migration','2026-12-20','migration');
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
VALUES('ff.ops.super:default:*','ff.ops.super','default','*',0,'20261220050800_ops_super_admin','2026-12-20','migration','2026-12-20','migration') ON CONFLICT(flag,scope,target) DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
VALUES('ff.ops.super:environment:development','ff.ops.super','environment','development',1,'20261220050800_ops_super_admin','2026-12-20','migration','2026-12-20','migration') ON CONFLICT(flag,scope,target) DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
VALUES('ff.ops.super:environment:test','ff.ops.super','environment','test',1,'20261220050800_ops_super_admin','2026-12-20','migration','2026-12-20','migration') ON CONFLICT(flag,scope,target) DO NOTHING;

INSERT OR IGNORE INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,created_by,updated_at,updated_by) VALUES('/admin/super','Administration',19,'Super Admin','admin.super.view','work','ff.ops.super',1,110,'2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,created_by,updated_at,updated_by) VALUES('/admin/it-requisitions','Administration',19,'IT requisitions','iam.requisition.view','work','ff.ops.super',1,111,'2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,created_by,updated_at,updated_by) VALUES('/admin/backups','Administration',19,'Backups','admin.super.view','work','ff.ops.super',1,112,'2026-12-20','migration','2026-12-20','migration');
