CREATE TABLE IF NOT EXISTS plan_resources (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 activity_id TEXT NOT NULL REFERENCES plan_activities(id), kind TEXT NOT NULL, item TEXT NOT NULL, quantity_milli INTEGER NOT NULL, unit TEXT NOT NULL, delivery_month TEXT, reserved_milli INTEGER NOT NULL DEFAULT 0, gate_detail TEXT NOT NULL, FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS plan_resources_company_id ON plan_resources(company_id);
CREATE INDEX IF NOT EXISTS plan_resources_project_id ON plan_resources(project_id);
CREATE INDEX IF NOT EXISTS plan_resources_activity_id ON plan_resources(activity_id);
CREATE TABLE IF NOT EXISTS plan_material_plans (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 schedule_id TEXT NOT NULL REFERENCES plan_documents(id), budget_id TEXT REFERENCES bud_documents(id), month TEXT NOT NULL, schedule_revision INTEGER NOT NULL, budget_revision INTEGER, state TEXT NOT NULL, reference TEXT NOT NULL, FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS plan_material_plans_company_id ON plan_material_plans(company_id);
CREATE INDEX IF NOT EXISTS plan_material_plans_project_id ON plan_material_plans(project_id);
CREATE INDEX IF NOT EXISTS plan_material_plans_schedule_id ON plan_material_plans(schedule_id);
CREATE INDEX IF NOT EXISTS plan_material_plans_budget_id ON plan_material_plans(budget_id);
CREATE TABLE IF NOT EXISTS plan_material_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 plan_id TEXT NOT NULL REFERENCES plan_material_plans(id), wbs_code TEXT NOT NULL, item TEXT NOT NULL, quantity_milli INTEGER NOT NULL, unit TEXT NOT NULL, amount_paise INTEGER NOT NULL, balance_paise INTEGER NOT NULL, gate_detail TEXT NOT NULL, FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS plan_material_lines_company_id ON plan_material_lines(company_id);
CREATE INDEX IF NOT EXISTS plan_material_lines_project_id ON plan_material_lines(project_id);
CREATE INDEX IF NOT EXISTS plan_material_lines_plan_id ON plan_material_lines(plan_id);
INSERT INTO core_photo_purposes(id,code,label,created_at,created_by,updated_at,updated_by) VALUES ('QUALITY','QUALITY','Quality','2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,position,label,permission,icon,flag,menu,created_at,created_by,updated_at,updated_by) VALUES ('/plan/material-plan','Planning',4,32,'Material plan','plan.resource.view','erp.group.projects','ff.plan.p1301',1,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,position,label,permission,icon,flag,menu,created_at,created_by,updated_at,updated_by) VALUES ('/plan/photos','Planning',4,33,'Site photos','plan.schedule.view','erp.group.projects','ff.plan.p1301',1,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,position,label,permission,icon,flag,menu,created_at,created_by,updated_at,updated_by) VALUES ('/plan/reports','Planning',4,34,'Planning reports','plan.schedule.view','erp.group.projects','ff.plan.p1301',1,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_signoff_chains(id,report_key,generated_by_role,alternate_role,approved_by_role,authorised_by_role,created_at,created_by,updated_at,updated_by) VALUES
 ('default-plan','plan','PLAN',NULL,'PM','PD','2026-12-24','migration','2026-12-24','migration'),
 ('default-weekly','weekly','SE','PLAN','CM','PM','2026-12-24','migration','2026-12-24','migration'),
 ('default-delay','delay','PLAN',NULL,'PM','COMMGR','2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
