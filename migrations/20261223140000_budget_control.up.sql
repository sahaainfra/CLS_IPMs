ALTER TABLE bud_cost_entries ADD COLUMN cost_code TEXT;
ALTER TABLE bud_cost_entries ADD COLUMN cost_head TEXT;
ALTER TABLE bud_cost_entries ADD COLUMN item TEXT;
ALTER TABLE bud_cost_entries ADD COLUMN vendor TEXT;
ALTER TABLE bud_cost_entries ADD COLUMN doc_no TEXT;
ALTER TABLE bud_cost_entries ADD COLUMN line_ref TEXT;
ALTER TABLE bud_cost_entries ADD COLUMN consumes TEXT;
ALTER TABLE bud_cost_entries ADD COLUMN quantity_milli INTEGER DEFAULT 0;
CREATE TABLE IF NOT EXISTS bud_checks (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 stage TEXT NOT NULL,wbs_code TEXT NOT NULL,cost_code TEXT,item TEXT,quantity_milli INTEGER,amount_paise INTEGER NOT NULL,result TEXT NOT NULL,blocked INTEGER NOT NULL,reference TEXT,detail TEXT,FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bud_checks_scope ON bud_checks(company_id,project_id);
CREATE TABLE IF NOT EXISTS bud_alerts (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 cost_code TEXT NOT NULL,level TEXT NOT NULL,reference TEXT NOT NULL,told_to TEXT,ack_by TEXT,ack_at TEXT,UNIQUE(company_id,project_id,reference,cost_code,level),FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bud_alerts_scope ON bud_alerts(company_id,project_id);
UPDATE wf_definitions SET active=0 WHERE chain='BUD_BUDGET' AND revision<3 AND created_by='migration' AND active=1 AND NOT EXISTS (SELECT 1 FROM wf_definitions WHERE id='BUD_BUDGET:3');
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by)
 SELECT 'BUD_BUDGET:3','BUD_BUDGET',3,'[{"code": "PCMGR", "role": "PCMGR", "label": "Project Controls Manager"}, {"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance", "dueHours": 24}, {"code": "PD", "role": "PD", "label": "Project Director"}, {"code": "DIR", "role": "DIR", "label": "Director", "when": {"field": "amount", "min": 50000000000}, "reason": "Below ₹50 crore"}]',CASE WHEN EXISTS(SELECT 1 FROM wf_definitions WHERE chain='BUD_BUDGET' AND active=1) THEN 0 ELSE 1 END,'2026-12-23','migration','2026-12-23','migration' WHERE NOT EXISTS(SELECT 1 FROM wf_definitions WHERE chain='BUD_BUDGET' AND revision=3);
UPDATE wf_definitions SET active=0 WHERE chain='BUD_CHANGE' AND revision<4 AND created_by='migration' AND active=1 AND NOT EXISTS (SELECT 1 FROM wf_definitions WHERE id='BUD_CHANGE:4');
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by)
 SELECT 'BUD_CHANGE:4','BUD_CHANGE',4,'[{"code": "PCMGR", "role": "PCMGR", "label": "Project Controls Manager"}, {"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance", "dueHours": 24}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "amountChange", "min": 201}, "reason": "Up to 2 %"}, {"code": "DIR", "role": "DIR", "label": "Director", "when": {"field": "amountChange", "min": 501}, "reason": "Up to 5 %"}]',CASE WHEN EXISTS(SELECT 1 FROM wf_definitions WHERE chain='BUD_CHANGE' AND active=1) THEN 0 ELSE 1 END,'2026-12-23','migration','2026-12-23','migration' WHERE NOT EXISTS(SELECT 1 FROM wf_definitions WHERE chain='BUD_CHANGE' AND revision=4);
UPDATE wf_definitions SET active=0 WHERE chain='BUD_CONTINGENCY' AND revision<3 AND created_by='migration' AND active=1 AND NOT EXISTS (SELECT 1 FROM wf_definitions WHERE id='BUD_CONTINGENCY:3');
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by)
 SELECT 'BUD_CONTINGENCY:3','BUD_CONTINGENCY',3,'[{"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance", "dueHours": 24}, {"code": "PD", "role": "PD", "label": "Project Director"}]',CASE WHEN EXISTS(SELECT 1 FROM wf_definitions WHERE chain='BUD_CONTINGENCY' AND active=1) THEN 0 ELSE 1 END,'2026-12-23','migration','2026-12-23','migration' WHERE NOT EXISTS(SELECT 1 FROM wf_definitions WHERE chain='BUD_CONTINGENCY' AND revision=3);
INSERT INTO core_signoff_chains(id,report_key,generated_by_role,approved_by_role,authorised_by_role,created_at,created_by,updated_at,updated_by) VALUES ('default-budget','budget','PCE','PM','DIR','2026-12-23','migration','2026-12-23','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_signoff_chains(id,report_key,generated_by_role,approved_by_role,authorised_by_role,created_at,created_by,updated_at,updated_by) VALUES ('default-hobudget','hobudget','ACC','ACCMGR','DIR','2026-12-23','migration','2026-12-23','migration') ON CONFLICT DO NOTHING;
INSERT INTO bud_reason_codes(id,company_id,code,name,created_at,created_by,updated_at,updated_by) SELECT id||':bud:RATE_CHANGE',id,'RATE_CHANGE','Rate change','2026-12-23','migration','2026-12-23','migration' FROM core_companies WHERE deleted_at IS NULL ON CONFLICT DO NOTHING;
INSERT INTO bud_reason_codes(id,company_id,code,name,created_at,created_by,updated_at,updated_by) SELECT id||':bud:NEW_ITEM',id,'NEW_ITEM','New item','2026-12-23','migration','2026-12-23','migration' FROM core_companies WHERE deleted_at IS NULL ON CONFLICT DO NOTHING;
INSERT INTO bud_reason_codes(id,company_id,code,name,created_at,created_by,updated_at,updated_by) SELECT id||':bud:QUANTITY_CHANGE',id,'QUANTITY_CHANGE','Quantity change','2026-12-23','migration','2026-12-23','migration' FROM core_companies WHERE deleted_at IS NULL ON CONFLICT DO NOTHING;
INSERT INTO bud_reason_codes(id,company_id,code,name,created_at,created_by,updated_at,updated_by) SELECT id||':bud:DRAWING_CHANGE',id,'DRAWING_CHANGE','Drawing change','2026-12-23','migration','2026-12-23','migration' FROM core_companies WHERE deleted_at IS NULL ON CONFLICT DO NOTHING;
INSERT INTO bud_reason_codes(id,company_id,code,name,created_at,created_by,updated_at,updated_by) SELECT id||':bud:OTHER',id,'OTHER','Other','2026-12-23','migration','2026-12-23','migration' FROM core_companies WHERE deleted_at IS NULL ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,position,label,permission,icon,flag,menu,created_at,created_by,updated_at,updated_by) VALUES ('/bud/reports','Projects',3,55,'Budget reports','bud.budget.view','erp.group.projects','ff.bud.p1201',1,'2026-12-23','migration','2026-12-23','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES ('ff.bud.pack69:default','ff.bud.pack69','default','*',0,'20261223140000_budget_control','2026-12-23','migration','2026-12-23','migration') ON CONFLICT DO NOTHING;
CREATE INDEX IF NOT EXISTS bud_checks_project ON bud_checks(project_id);
CREATE INDEX IF NOT EXISTS bud_alerts_project ON bud_alerts(project_id);
