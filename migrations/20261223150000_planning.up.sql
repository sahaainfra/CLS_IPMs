CREATE TABLE IF NOT EXISTS plan_documents (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 kind TEXT NOT NULL,reference TEXT NOT NULL,title TEXT NOT NULL,state TEXT NOT NULL,baseline_no INTEGER,finish_date TEXT,payload TEXT NOT NULL,UNIQUE(company_id,reference),FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS plan_documents_project ON plan_documents(project_id,company_id);
CREATE TABLE IF NOT EXISTS plan_calendars (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 name TEXT NOT NULL,off_day INTEGER NOT NULL,holidays TEXT NOT NULL,UNIQUE(company_id,project_id,name),FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS plan_calendars_project ON plan_calendars(project_id,company_id);
CREATE TABLE IF NOT EXISTS plan_activities (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 schedule_id TEXT NOT NULL REFERENCES plan_documents(id),code TEXT NOT NULL,title TEXT NOT NULL,wbs_code TEXT,starts TEXT NOT NULL,finish TEXT NOT NULL,state TEXT NOT NULL,critical INTEGER NOT NULL,late INTEGER NOT NULL,quantity_milli INTEGER,unit TEXT,milestone TEXT,contract_date TEXT,baseline_date TEXT,UNIQUE(schedule_id,code),FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS plan_activities_project ON plan_activities(project_id,company_id);
CREATE TABLE IF NOT EXISTS plan_links (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 schedule_id TEXT NOT NULL REFERENCES plan_documents(id),predecessor TEXT NOT NULL,successor TEXT NOT NULL,UNIQUE(schedule_id,predecessor,successor),FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS plan_links_project ON plan_links(project_id,company_id);
CREATE TABLE IF NOT EXISTS plan_constraints (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 activity_id TEXT NOT NULL REFERENCES plan_activities(id),title TEXT NOT NULL,kind TEXT NOT NULL,owner TEXT NOT NULL,due TEXT NOT NULL,state TEXT NOT NULL,check_id TEXT REFERENCES bud_checks(id),FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS plan_constraints_project ON plan_constraints(project_id,company_id);
CREATE TABLE IF NOT EXISTS plan_progress (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 schedule_id TEXT NOT NULL REFERENCES plan_documents(id),day TEXT NOT NULL,actual_bp INTEGER NOT NULL,UNIQUE(schedule_id,day),FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS plan_progress_project ON plan_progress(project_id,company_id);
CREATE TABLE IF NOT EXISTS plan_commitments (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 weekly_id TEXT NOT NULL REFERENCES plan_documents(id),activity_id TEXT NOT NULL REFERENCES plan_activities(id),done INTEGER NOT NULL,miss TEXT,UNIQUE(weekly_id,activity_id),FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS plan_commitments_project ON plan_commitments(project_id,company_id);
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES ('ff.plan.p1301:default:*','ff.plan.p1301','default','*',0,'20261223150000_planning','2026-12-22','migration','2026-12-22','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES ('ff.plan.p1301:environment:development','ff.plan.p1301','environment','development',1,'20261223150000_planning','2026-12-22','migration','2026-12-22','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES ('ff.plan.p1301:environment:test','ff.plan.p1301','environment','test',1,'20261223150000_planning','2026-12-22','migration','2026-12-22','migration') ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET id='/plan/home',label='Planning home',permission='plan.schedule.view',flag='ff.plan.p1301',icon='erp.group.projects' WHERE id='/planning' AND NOT EXISTS(SELECT 1 FROM ui_navigation_entries WHERE id='/plan/home');
INSERT INTO ui_navigation_entries(id,group_name,group_order,position,label,permission,icon,flag,menu,created_at,created_by,updated_at,updated_by) VALUES ('/plan/weekly','Planning',4,10,'Planning weekly','plan.schedule.view','erp.group.projects','ff.plan.p1301',0,'2026-12-23','migration','2026-12-23','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,position,label,permission,icon,flag,menu,created_at,created_by,updated_at,updated_by) VALUES ('/plan/schedule','Planning',4,11,'Planning schedule','plan.schedule.view','erp.group.projects','ff.plan.p1301',0,'2026-12-23','migration','2026-12-23','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,position,label,permission,icon,flag,menu,created_at,created_by,updated_at,updated_by) VALUES ('/plan/material','Planning',4,12,'Planning material','plan.schedule.view','erp.group.projects','ff.plan.p1301',0,'2026-12-23','migration','2026-12-23','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,position,label,permission,icon,flag,menu,created_at,created_by,updated_at,updated_by) VALUES ('/plan/milestones','Planning',4,13,'Planning milestones','plan.schedule.view','erp.group.projects','ff.plan.p1301',0,'2026-12-23','migration','2026-12-23','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,position,label,permission,icon,flag,menu,created_at,created_by,updated_at,updated_by) VALUES ('/plan/lookahead','Planning',4,14,'Planning lookahead','plan.schedule.view','erp.group.projects','ff.plan.p1301',0,'2026-12-23','migration','2026-12-23','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,position,label,permission,icon,flag,menu,created_at,created_by,updated_at,updated_by) VALUES ('/plan/approvals','Planning',4,15,'Planning approvals','plan.schedule.view','erp.group.projects','ff.plan.p1301',0,'2026-12-23','migration','2026-12-23','migration') ON CONFLICT DO NOTHING;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES ('PLAN_SCHEDULE:2','PLAN_SCHEDULE',2,'[{"code": "PCMGR", "label": "Project Controls Manager", "role": "PCMGR", "dueHours": 48}, {"code": "PM", "label": "Project Manager", "role": "PM", "dueHours": 48}]',1,'2026-12-23','migration','2026-12-23','migration') ON CONFLICT DO NOTHING;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES ('PLAN_BASELINE:2','PLAN_BASELINE',2,'[{"code": "PCMGR", "label": "Project Controls Manager", "role": "PCMGR", "dueHours": 48}, {"code": "PM", "label": "Project Manager", "role": "PM", "dueHours": 48}, {"code": "FIN", "label": "Finance", "role": "ACCMGR", "dueHours": 24, "reason": "No money involved", "when": {"field": "revisionType", "op": "in", "value": ["EOT", "SCOPE"]}}, {"code": "PD", "label": "Project Director", "role": "PD", "dueHours": 72}]',1,'2026-12-23','migration','2026-12-23','migration') ON CONFLICT DO NOTHING;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES ('PLAN_WEEKLY:2','PLAN_WEEKLY',2,'[{"code": "CM", "label": "Construction Manager", "role": "CM", "dueHours": 48}, {"code": "PM", "label": "Project Manager", "role": "PM", "dueHours": 48}]',1,'2026-12-23','migration','2026-12-23','migration') ON CONFLICT DO NOTHING;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES ('PLAN_DELAY:2','PLAN_DELAY',2,'[{"code": "PM", "label": "Project Manager", "role": "PM", "dueHours": 48}, {"code": "FIN", "label": "Finance", "role": "ACCMGR", "dueHours": 24, "reason": "No money involved", "when": {"field": "impactDays", "min": 1}}, {"code": "COMMGR", "label": "Commercial Manager", "role": "COMMGR", "dueHours": 72}]',1,'2026-12-23','migration','2026-12-23','migration') ON CONFLICT DO NOTHING;
CREATE INDEX IF NOT EXISTS plan_documents_company_id ON plan_documents(company_id);
CREATE INDEX IF NOT EXISTS plan_activities_company_id ON plan_activities(company_id);
CREATE INDEX IF NOT EXISTS plan_links_company_id ON plan_links(company_id);
CREATE INDEX IF NOT EXISTS plan_calendars_company_id ON plan_calendars(company_id);
CREATE INDEX IF NOT EXISTS plan_commitments_company_id ON plan_commitments(company_id);
CREATE INDEX IF NOT EXISTS plan_commitments_activity_id ON plan_commitments(activity_id);
CREATE INDEX IF NOT EXISTS plan_constraints_company_id ON plan_constraints(company_id);
CREATE INDEX IF NOT EXISTS plan_constraints_activity_id ON plan_constraints(activity_id);
CREATE INDEX IF NOT EXISTS plan_constraints_check_id ON plan_constraints(check_id);
CREATE INDEX IF NOT EXISTS plan_progress_company_id ON plan_progress(company_id);
