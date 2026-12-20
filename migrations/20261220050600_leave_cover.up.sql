CREATE TABLE IF NOT EXISTS hr_covers (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 project_id TEXT,request_id TEXT,person TEXT,substitute TEXT,start_on TEXT,end_on TEXT,state TEXT,notes TEXT,summary TEXT,UNIQUE(company_id,request_id)
);
CREATE TABLE IF NOT EXISTS hr_cover_items (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 cover_id TEXT,item_id TEXT,keep INTEGER DEFAULT 0,UNIQUE(cover_id,item_id)
);
ALTER TABLE wf_delegations ADD COLUMN cover_id TEXT;
ALTER TABLE wf_delegations ADD COLUMN instance_id TEXT;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
VALUES('ff.hr.p0702:default:*','ff.hr.p0702','default','*',0,'20261220050600_leave_cover','2026-12-20','migration','2026-12-20','migration') ON CONFLICT(flag,scope,target) DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
VALUES('ff.hr.p0702:environment:development','ff.hr.p0702','environment','development',1,'20261220050600_leave_cover','2026-12-20','migration','2026-12-20','migration') ON CONFLICT(flag,scope,target) DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
VALUES('ff.hr.p0702:environment:test','ff.hr.p0702','environment','test',1,'20261220050600_leave_cover','2026-12-20','migration','2026-12-20','migration') ON CONFLICT(flag,scope,target) DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,created_by,updated_at,updated_by)
VALUES('/hr/cover','My Work',(SELECT min(group_order) FROM ui_navigation_entries WHERE group_name='My Work'),'Leave cover','ui.home.view','work','ff.hr.p0702',1,80,'2026-12-20','migration','2026-12-20','migration') ON CONFLICT(id) DO NOTHING;
