CREATE TABLE IF NOT EXISTS ops_project_backups (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),project_id TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,
 deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 run_id TEXT NOT NULL,cadence TEXT NOT NULL CHECK(cadence IN ('weekly','monthly','manual')),period TEXT NOT NULL,
 request_key TEXT NOT NULL,reason TEXT NOT NULL,target TEXT,
 state TEXT NOT NULL CHECK(state IN ('Running','Verified','Incomplete','Failed')),
 bytes INTEGER,digest TEXT,summary TEXT,failure TEXT,
 keep_forever INTEGER NOT NULL DEFAULT 0 CHECK(keep_forever IN (0,1)),purged_at TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id,created_by,request_key)
);
CREATE INDEX IF NOT EXISTS ops_project_backups_history ON ops_project_backups(company_id,project_id,created_at);
CREATE INDEX IF NOT EXISTS ops_project_backups_project ON ops_project_backups(project_id);
CREATE TABLE IF NOT EXISTS ops_project_backup_schedules (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),project_id TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,
 deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 monthly INTEGER NOT NULL DEFAULT 1 CHECK(monthly IN (0,1)),
 monthly_day INTEGER NOT NULL DEFAULT 1 CHECK(monthly_day BETWEEN 1 AND 28),
 weekly INTEGER NOT NULL DEFAULT 1 CHECK(weekly IN (0,1)),
 weekly_day INTEGER NOT NULL DEFAULT 0 CHECK(weekly_day BETWEEN 0 AND 6),
 weekly_keep INTEGER NOT NULL DEFAULT 8 CHECK(weekly_keep>0),
 monthly_keep INTEGER NOT NULL DEFAULT 12 CHECK(monthly_keep>0),
 manual_keep INTEGER NOT NULL DEFAULT 12 CHECK(manual_keep>0),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id)
);
CREATE INDEX IF NOT EXISTS ops_project_backup_schedules_project ON ops_project_backup_schedules(project_id);
ALTER TABLE ops_restore_requests ADD COLUMN copy_kind TEXT;
ALTER TABLE ops_restore_requests ADD COLUMN expires_at TEXT;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES('OPS_PROJECT_POLICY:1','OPS_PROJECT_POLICY',1,'[{"code": "DIR", "role": "DIR", "label": "Director", "when": {"field": "reasonType", "except": "director"}}, {"code": "SUPERADMIN", "role": "SUPERADMIN", "label": "Super Admin", "when": {"field": "reasonType", "equals": "director"}}]',1,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES('OPS_PROJECT_DOWNLOAD:1','OPS_PROJECT_DOWNLOAD',1,'[{"code": "SUPERADMIN", "role": "SUPERADMIN", "label": "Super Admin"}, {"code": "DIR", "role": "DIR", "label": "Director", "when": {"field": "reasonType", "equals": "readable"}}]',1,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES('ff.ops.project_backup:default:*','ff.ops.project_backup','default','*',0,'20261224160000_project_backup','2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES('ff.ops.project_backup:environment:development','ff.ops.project_backup','environment','development',1,'20261224160000_project_backup','2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES('ff.ops.project_backup:environment:test','ff.ops.project_backup','environment','test',1,'20261224160000_project_backup','2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
-- A Project Director opens the same page and sees only their own project.
UPDATE ui_navigation_entries SET permission='ops.backup.project.view' WHERE id='/admin/backups';
