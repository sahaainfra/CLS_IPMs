CREATE TABLE IF NOT EXISTS bud_documents (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),project_id TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 kind TEXT NOT NULL,reference TEXT NOT NULL,state TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 0,parent_id TEXT REFERENCES bud_documents(id),amount_paise INTEGER NOT NULL,reason TEXT NOT NULL,due_on TEXT,payload TEXT NOT NULL,UNIQUE(company_id,kind,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bud_documents_scope ON bud_documents(company_id,project_id);
CREATE INDEX IF NOT EXISTS bud_documents_parent_id ON bud_documents(parent_id);
CREATE TABLE IF NOT EXISTS bud_lines (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),project_id TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 budget_id TEXT NOT NULL REFERENCES bud_documents(id),wbs_code TEXT,resource TEXT NOT NULL,category TEXT NOT NULL,cost_code TEXT NOT NULL,quantity_milli INTEGER NOT NULL,unit TEXT NOT NULL,rate_paise INTEGER NOT NULL,generated_paise INTEGER NOT NULL,amount_paise INTEGER NOT NULL,sale_paise INTEGER NOT NULL,reason TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bud_lines_scope ON bud_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS bud_lines_budget_id ON bud_lines(budget_id);
CREATE TABLE IF NOT EXISTS bud_phases (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),project_id TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 budget_id TEXT NOT NULL REFERENCES bud_documents(id),month TEXT NOT NULL,profile TEXT NOT NULL,cost_paise INTEGER NOT NULL,sale_paise INTEGER NOT NULL,UNIQUE(budget_id,month,deleted_at),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bud_phases_scope ON bud_phases(company_id,project_id);
CREATE INDEX IF NOT EXISTS bud_phases_budget_id ON bud_phases(budget_id);
CREATE TABLE IF NOT EXISTS bud_cost_entries (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),project_id TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 wbs_code TEXT NOT NULL,kind TEXT NOT NULL,amount_paise INTEGER NOT NULL,event_id TEXT NOT NULL,UNIQUE(company_id,event_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bud_cost_entries_scope ON bud_cost_entries(company_id,project_id);
CREATE INDEX IF NOT EXISTS bud_cost_entries_wbs_code ON bud_cost_entries(wbs_code);
INSERT INTO ui_navigation_entries(id,group_name,group_order,position,label,permission,icon,flag,menu,created_at,created_by,updated_at,updated_by) VALUES ('/proj/reports','Projects',3,44,'Project reports','proj.project.view','erp.group.projects','ff.proj.p1001',1,'2026-12-22','migration','2026-12-22','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,position,label,permission,icon,flag,menu,created_at,created_by,updated_at,updated_by) VALUES ('/bud/home','Projects',3,45,'Budget home','bud.budget.view','erp.group.projects','ff.bud.p1201',1,'2026-12-22','migration','2026-12-22','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,position,label,permission,icon,flag,menu,created_at,created_by,updated_at,updated_by) VALUES ('/bud/budgets','Projects',3,46,'Budgets','bud.budget.view','erp.group.projects','ff.bud.p1201',0,'2026-12-22','migration','2026-12-22','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,position,label,permission,icon,flag,menu,created_at,created_by,updated_at,updated_by) VALUES ('/bud/change','Projects',3,47,'Budget change','bud.change.create','erp.group.projects','ff.bud.p1201',0,'2026-12-22','migration','2026-12-22','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,position,label,permission,icon,flag,menu,created_at,created_by,updated_at,updated_by) VALUES ('/bud/generate','Projects',3,48,'Make budget from baseline','bud.budget.create','erp.group.projects','ff.bud.p1201',0,'2026-12-22','migration','2026-12-22','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_signoff_chains(id,report_key,generated_by_role,approved_by_role,authorised_by_role,created_at,created_by,updated_at,updated_by) VALUES ('default-project','project','PCE','PM','DIR','2026-12-22','migration','2026-12-22','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_signoff_chains(id,report_key,generated_by_role,approved_by_role,authorised_by_role,created_at,created_by,updated_at,updated_by) VALUES ('default-projmoney','projmoney','ACC','COMMGR','DIR','2026-12-22','migration','2026-12-22','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES ('ff.bud.p1201:default:*','ff.bud.p1201','default','*',0,'20261222162500_project_reports_budget','2026-12-22','migration','2026-12-22','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES ('ff.bud.p1201:environment:development','ff.bud.p1201','environment','development',1,'20261222162500_project_reports_budget','2026-12-22','migration','2026-12-22','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES ('ff.bud.p1201:environment:test','ff.bud.p1201','environment','test',1,'20261222162500_project_reports_budget','2026-12-22','migration','2026-12-22','migration') ON CONFLICT DO NOTHING;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES ('BUD_BUDGET:2','BUD_BUDGET',2,'[{"code": "PCMGR", "role": "PCMGR", "label": "Project Controls Manager"}, {"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance"}, {"code": "PD", "role": "PD", "label": "Project Director"}, {"code": "DIR", "role": "DIR", "label": "Director", "when": {"field": "amount", "min": 50000000000}, "reason": "Below ₹50 crore"}]',1,'2026-12-22','migration','2026-12-22','migration') ON CONFLICT DO NOTHING;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES ('BUD_CHANGE:2','BUD_CHANGE',2,'[{"code": "PCMGR", "role": "PCMGR", "label": "Project Controls Manager"}, {"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance"}]',1,'2026-12-22','migration','2026-12-22','migration') ON CONFLICT DO NOTHING;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES ('BUD_CONTINGENCY:2','BUD_CONTINGENCY',2,'[{"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance"}, {"code": "PD", "role": "PD", "label": "Project Director"}]',1,'2026-12-22','migration','2026-12-22','migration') ON CONFLICT DO NOTHING;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES ('BUD_POLICY:2','BUD_POLICY',2,'[{"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance"}, {"code": "PD", "role": "PD", "label": "Project Director"}]',1,'2026-12-22','migration','2026-12-22','migration') ON CONFLICT DO NOTHING;
CREATE INDEX IF NOT EXISTS bud_documents_project ON bud_documents(project_id);
CREATE INDEX IF NOT EXISTS bud_lines_project ON bud_lines(project_id);
CREATE INDEX IF NOT EXISTS bud_phases_project ON bud_phases(project_id);
CREATE INDEX IF NOT EXISTS bud_cost_entries_project ON bud_cost_entries(project_id);
CREATE TABLE IF NOT EXISTS proj_milestone_payments (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),project_id TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 record_id TEXT NOT NULL REFERENCES proj_records(id),amount_paise INTEGER,share_bp INTEGER,
 CHECK((amount_paise IS NULL) <> (share_bp IS NULL)), UNIQUE(company_id,project_id,record_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS proj_milestone_payments_record_id ON proj_milestone_payments(record_id);
CREATE INDEX IF NOT EXISTS proj_milestone_payments_project ON proj_milestone_payments(project_id);
-- Keep the legacy bookmark reachable. Only the new dashboard is listed.
UPDATE ui_navigation_entries SET menu=0,permission='bud.budget.view',flag='ff.bud.p1201'
 WHERE id='/budgets' AND flag='ff.ui.p0307' AND permission='bud.budget.create' AND company_id IS NULL;
