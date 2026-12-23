CREATE TABLE IF NOT EXISTS plan_code_masks (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 mask TEXT NOT NULL, separator TEXT NOT NULL, settings TEXT NOT NULL, UNIQUE(company_id,project_id), FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS plan_code_masks_project ON plan_code_masks(project_id,company_id);
CREATE INDEX IF NOT EXISTS plan_code_masks_company_id ON plan_code_masks(company_id);
CREATE TABLE IF NOT EXISTS plan_lookaheads (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 schedule_id TEXT NOT NULL REFERENCES plan_documents(id),start_on TEXT NOT NULL,snapshot TEXT NOT NULL, FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS plan_lookaheads_project ON plan_lookaheads(project_id,company_id);
CREATE INDEX IF NOT EXISTS plan_lookaheads_company_id ON plan_lookaheads(company_id);
CREATE INDEX IF NOT EXISTS plan_lookaheads_schedule_id ON plan_lookaheads(schedule_id);
ALTER TABLE plan_activities ADD COLUMN wbs_node_id TEXT REFERENCES proj_wbs(id);
CREATE INDEX IF NOT EXISTS plan_activities_wbs_node_id ON plan_activities(wbs_node_id);
ALTER TABLE plan_activities ADD COLUMN project_milestone_id TEXT REFERENCES proj_milestones(id);
CREATE INDEX IF NOT EXISTS plan_activities_project_milestone_id ON plan_activities(project_milestone_id);
ALTER TABLE plan_activities ADD COLUMN location_id TEXT;
ALTER TABLE plan_activities ADD COLUMN crew TEXT;
ALTER TABLE plan_activities ADD COLUMN activity_type TEXT;
ALTER TABLE plan_activities ADD COLUMN progress_bp INTEGER;
ALTER TABLE plan_activities ADD COLUMN boq_ids TEXT;
ALTER TABLE plan_commitments ADD COLUMN progress_bp INTEGER;
ALTER TABLE plan_commitments ADD COLUMN planned_on TEXT;
ALTER TABLE plan_commitments ADD COLUMN recorded_on TEXT;
ALTER TABLE plan_constraints ADD COLUMN gate_detail TEXT;
ALTER TABLE proj_milestones ADD COLUMN forecast_date TEXT;
ALTER TABLE proj_milestones ADD COLUMN forecast_at TEXT;
ALTER TABLE ctr_milestones ADD COLUMN forecast_date TEXT;
ALTER TABLE ctr_milestones ADD COLUMN forecast_at TEXT;
UPDATE plan_activities SET wbs_node_id=(SELECT w.id FROM proj_wbs w WHERE w.company_id=plan_activities.company_id AND w.project_id=plan_activities.project_id AND w.code=plan_activities.wbs_code AND w.deleted_at IS NULL) WHERE wbs_node_id IS NULL AND wbs_code IS NOT NULL;
UPDATE plan_activities SET project_milestone_id=(SELECT m.id FROM proj_milestones m JOIN proj_records r ON r.id=m.record_id WHERE m.company_id=plan_activities.company_id AND m.project_id=plan_activities.project_id AND r.reference=plan_activities.milestone AND m.deleted_at IS NULL AND r.deleted_at IS NULL) WHERE project_milestone_id IS NULL AND milestone IS NOT NULL;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES ('ff.plan.p1305:default:*','ff.plan.p1305','default','*',0,'20261224120000_planning_field','2026-12-22','migration','2026-12-22','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES ('ff.plan.p1305:environment:development','ff.plan.p1305','environment','development',1,'20261224120000_planning_field','2026-12-22','migration','2026-12-22','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES ('ff.plan.p1305:environment:test','ff.plan.p1305','environment','test',1,'20261224120000_planning_field','2026-12-22','migration','2026-12-22','migration') ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET menu=1,position=24,permission='plan.schedule.view',flag='ff.plan.p1301',label='Milestones' WHERE id='/plan/milestones';
UPDATE ui_navigation_entries SET menu=1,position=32,permission='plan.weekly_plan.view',flag='ff.plan.p1304',label='Weekly Work Plan' WHERE id='/plan/weekly';
INSERT INTO ui_navigation_entries(id,group_name,group_order,position,label,permission,icon,flag,menu,created_at,created_by,updated_at,updated_by) VALUES ('/plan/delays','Planning',4,33,'Delay Register','plan.delay.view','erp.group.projects','ff.plan.p1305',1,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,position,label,permission,icon,flag,menu,created_at,created_by,updated_at,updated_by) VALUES ('/plan/tia','Planning',4,34,'Time Impact Analysis','plan.delay.analyse','erp.group.projects','ff.plan.p1305',1,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,position,label,permission,icon,flag,menu,created_at,created_by,updated_at,updated_by) VALUES ('/plan/delay-summary','Planning',4,35,'Delay Summary','plan.delay.view','erp.group.projects','ff.plan.p1305',1,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,position,label,permission,icon,flag,menu,created_at,created_by,updated_at,updated_by) VALUES ('/plan/calendars','Planning',4,36,'Work Calendars','plan.calendar.view','erp.group.projects','ff.plan.p1301',1,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET position=25 WHERE id='/plan/gantt';
UPDATE ui_navigation_entries SET position=26 WHERE id='/plan/histogram';
UPDATE ui_navigation_entries SET position=27 WHERE id='/plan/programme';
UPDATE ui_navigation_entries SET position=28 WHERE id='/plan/import';
UPDATE ui_navigation_entries SET position=29 WHERE id='/plan/baselines';
UPDATE ui_navigation_entries SET position=30 WHERE id='/plan/variance';
UPDATE ui_navigation_entries SET position=30 WHERE id='/plan/lookahead';
