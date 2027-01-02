-- Productivity against the norms (ERP-394). The daily figures are not stored: they
-- are counted from the approved measurement, the approved labour and the rate
-- analysis each time, so that a corrected paper never leaves an old figure behind.
-- Stored is only what nobody else knows: which rate analysis is the norm of a work
-- that the estimate does not name, and which work a machine stood on.
CREATE TABLE IF NOT EXISTS site_productivity_norms (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 wbs_code TEXT NOT NULL,
 unit TEXT NOT NULL,
 -- The number of the rate analysis. Its released revisions follow by themselves.
 analysis_code TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS site_productivity_norms_company_id_idx ON site_productivity_norms(company_id);
CREATE INDEX IF NOT EXISTS site_productivity_norms_project_id_idx ON site_productivity_norms(project_id,company_id);
CREATE UNIQUE INDEX IF NOT EXISTS site_productivity_norms_work_key ON site_productivity_norms(company_id,project_id,wbs_code,unit) WHERE deleted_at IS NULL;
-- The hours of a machine log on the works of its day. Together they are never more
-- than the working hours of the log.
CREATE TABLE IF NOT EXISTS site_productivity_machines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 entry_id TEXT NOT NULL REFERENCES plant_entries(id),
 activity_id TEXT NOT NULL REFERENCES plan_activities(id),
 hours_milli INTEGER NOT NULL CHECK(hours_milli>0),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS site_productivity_machines_company_id_idx ON site_productivity_machines(company_id);
CREATE INDEX IF NOT EXISTS site_productivity_machines_project_id_idx ON site_productivity_machines(project_id,company_id);
CREATE INDEX IF NOT EXISTS site_productivity_machines_activity_id_idx ON site_productivity_machines(activity_id);
CREATE UNIQUE INDEX IF NOT EXISTS site_productivity_machines_work_key ON site_productivity_machines(entry_id,activity_id) WHERE deleted_at IS NULL;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.site.p0524:default:*','ff.site.p0524','default','*',0,'20270105139400_site_productivity','2027-01-05','migration','2027-01-05','migration'),
('ff.site.p0524:environment:development','ff.site.p0524','environment','development',1,'20270105139400_site_productivity','2027-01-05','migration','2027-01-05','migration'),
('ff.site.p0524:environment:test','ff.site.p0524','environment','test',1,'20270105139400_site_productivity','2027-01-05','migration','2027-01-05','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,created_by,updated_at,updated_by) VALUES
('/site/productivity','Site work',5,'Productivity','site.productivity.view','site','ff.site.p0524',1,18,'2027-01-05','migration','2027-01-05','migration') ON CONFLICT DO NOTHING;
