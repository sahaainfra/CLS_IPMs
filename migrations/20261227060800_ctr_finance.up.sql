CREATE TABLE IF NOT EXISTS ctr_sub_guarantees (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 work_order_id TEXT NOT NULL REFERENCES ctr_work_orders(id), direction TEXT NOT NULL DEFAULT 'RECEIVED' CHECK(direction='RECEIVED'),
 bank TEXT NOT NULL, last_four TEXT NOT NULL CHECK(length(last_four)=4), purpose TEXT NOT NULL CHECK(purpose IN ('ADVANCE','RETENTION','SECURITY')),
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0), valid_to TEXT NOT NULL, checked_by TEXT, checked_on TEXT,
 decision TEXT, history TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(history)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ctr_sub_guarantees_scope ON ctr_sub_guarantees(company_id,project_id,valid_to);
CREATE INDEX IF NOT EXISTS ctr_sub_guarantees_work_order ON ctr_sub_guarantees(work_order_id);
CREATE TABLE IF NOT EXISTS ctr_defect_parts (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 work_order_id TEXT NOT NULL REFERENCES ctr_work_orders(id), part TEXT NOT NULL, share_bp INTEGER NOT NULL CHECK(share_bp BETWEEN 1 AND 10000),
 months INTEGER NOT NULL CHECK(months>=0), basis TEXT NOT NULL, certificate TEXT, taken_over TEXT, start_on TEXT, end_on TEXT,
 extensions TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(extensions)),
 UNIQUE(work_order_id,part), FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ctr_defect_parts_scope ON ctr_defect_parts(company_id,project_id,end_on);
ALTER TABLE ctr_advances ADD COLUMN guarantee_id TEXT REFERENCES ctr_sub_guarantees(id);
ALTER TABLE ctr_advances ADD COLUMN site_evidence TEXT;
ALTER TABLE ctr_advances ADD COLUMN remark TEXT;
ALTER TABLE ctr_retention_releases ADD COLUMN guarantee_id TEXT REFERENCES ctr_sub_guarantees(id);
ALTER TABLE ctr_retention_releases ADD COLUMN part_id TEXT REFERENCES ctr_defect_parts(id);
ALTER TABLE ctr_retention_releases ADD COLUMN kind TEXT NOT NULL DEFAULT 'RETENTION' CHECK(kind IN ('RETENTION','SECURITY'));
ALTER TABLE ctr_retention_releases ADD COLUMN checklist TEXT;
ALTER TABLE ctr_retention_releases ADD COLUMN remark TEXT;
CREATE INDEX IF NOT EXISTS ctr_advances_guarantee ON ctr_advances(guarantee_id);
CREATE INDEX IF NOT EXISTS ctr_releases_guarantee ON ctr_retention_releases(guarantee_id);
CREATE INDEX IF NOT EXISTS ctr_releases_part ON ctr_retention_releases(part_id);
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/advances',group_name,group_order,'Advances','ctr.advance.view','folder','ff.ctr.p1711',1,38,'2026-12-27','2026-12-27','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/retention',group_name,group_order,'Retention','ctr.retention.view','folder','ff.ctr.p1711',1,39,'2026-12-27','2026-12-27','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/sub-guarantees',group_name,group_order,'Guarantees received','ctr.advance.view','folder','ff.ctr.p1711',1,40,'2026-12-27','2026-12-27','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/defect-liability',group_name,group_order,'Defect liability','ctr.retention.view','folder','ff.ctr.p1711',1,41,'2026-12-27','2026-12-27','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
CREATE INDEX IF NOT EXISTS ctr_sub_guarantees_project ON ctr_sub_guarantees(project_id);
CREATE INDEX IF NOT EXISTS ctr_defect_parts_project ON ctr_defect_parts(project_id);
