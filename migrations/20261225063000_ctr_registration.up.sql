CREATE TABLE IF NOT EXISTS ctr_subcontractor_requests (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 subcontractor_id TEXT NOT NULL REFERENCES ctr_subcontractors(id),
 kind TEXT NOT NULL CHECK(kind IN ('INITIAL','CHANGE','RENEWAL','BLACKLIST')),
 state TEXT NOT NULL DEFAULT 'DRAFT',
 prior_id TEXT REFERENCES ctr_subcontractor_requests(id),
 proposal TEXT NOT NULL, reason TEXT, comparison_no TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ctr_scr_history ON ctr_subcontractor_requests(subcontractor_id,company_id);
CREATE INDEX IF NOT EXISTS ctr_scr_company ON ctr_subcontractor_requests(company_id,state);
CREATE INDEX IF NOT EXISTS ctr_scr_prior ON ctr_subcontractor_requests(prior_id);
CREATE INDEX IF NOT EXISTS ctr_scr_project ON ctr_subcontractor_requests(project_id,company_id);
CREATE UNIQUE INDEX IF NOT EXISTS ctr_scr_pending ON ctr_subcontractor_requests(subcontractor_id) WHERE state IN ('DRAFT','RETURNED','SUBMITTED') AND deleted_at IS NULL;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('CTR_SUB_CHANGE:1','CTR_SUB_CHANGE',1,'[{"code":"COMMGR","role":"COMMGR","label":"Commercial Manager"}]',1,'2026-12-25','migration','2026-12-25','migration')
ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/ctr/subcontractors','Subcontracts',14,'Subcontractors','ctr.subcontractor.view','folder','ff.ctr.p1703',1,232,'2026-12-25','2026-12-25','migration','migration'),
('/ctr/subcontractors/new','Subcontracts',14,'Add subcontractor','ctr.subcontractor.register','folder','ff.ctr.p1703',0,233,'2026-12-25','2026-12-25','migration','migration'),
('/ctr/subcontractor-changes','Subcontracts',14,'Subcontractor changes','ctr.subcontractor.view','folder','ff.ctr.p1703',1,234,'2026-12-25','2026-12-25','migration','migration')
ON CONFLICT DO NOTHING;
