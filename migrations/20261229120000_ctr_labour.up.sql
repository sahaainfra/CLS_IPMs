-- ERP-075: the labour a subcontractor promised, who came each day, the proofs
-- of each month and the waivers of the payment check.
CREATE TABLE IF NOT EXISTS ctr_labour_commitments (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 work_order_id TEXT NOT NULL REFERENCES ctr_work_orders(id),
 subcontractor_id TEXT NOT NULL REFERENCES ctr_subcontractors(id),
 trade TEXT NOT NULL,
 workers INTEGER NOT NULL CHECK(workers>=0),
 from_on TEXT NOT NULL,
 to_on TEXT NOT NULL CHECK(to_on>=from_on),
 reason TEXT,
 history TEXT NOT NULL DEFAULT '[]',
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ctr_labour_commitments_firm_idx ON ctr_labour_commitments(subcontractor_id,project_id,from_on);
CREATE INDEX IF NOT EXISTS ctr_labour_commitments_order_idx ON ctr_labour_commitments(work_order_id);
CREATE INDEX IF NOT EXISTS ctr_labour_commitments_project_idx ON ctr_labour_commitments(project_id,company_id);
CREATE INDEX IF NOT EXISTS ctr_labour_commitments_company_idx ON ctr_labour_commitments(company_id,project_id);
CREATE TABLE IF NOT EXISTS ctr_labour_days (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 subcontractor_id TEXT NOT NULL REFERENCES ctr_subcontractors(id),
 day TEXT NOT NULL,
 trade TEXT NOT NULL,
 workers INTEGER NOT NULL CHECK(workers>=0),
 UNIQUE(company_id,project_id,subcontractor_id,day,trade),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ctr_labour_days_firm_idx ON ctr_labour_days(subcontractor_id,day);
CREATE INDEX IF NOT EXISTS ctr_labour_days_project_idx ON ctr_labour_days(project_id,company_id);
CREATE TABLE IF NOT EXISTS ctr_compliance (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 subcontractor_id TEXT NOT NULL REFERENCES ctr_subcontractors(id),
 period TEXT NOT NULL,
 items TEXT NOT NULL DEFAULT '{}',
 wages TEXT NOT NULL DEFAULT '[]',
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','ENTERED','RETURNED','VERIFIED')),
 entered_by TEXT, entered_at TEXT,
 verified_by TEXT, verified_at TEXT,
 remark TEXT,
 history TEXT NOT NULL DEFAULT '[]',
 UNIQUE(company_id,project_id,subcontractor_id,period),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ctr_compliance_firm_idx ON ctr_compliance(subcontractor_id,period);
CREATE INDEX IF NOT EXISTS ctr_compliance_project_idx ON ctr_compliance(project_id,company_id);
CREATE TABLE IF NOT EXISTS ctr_pay_waivers (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 subcontractor_id TEXT NOT NULL REFERENCES ctr_subcontractors(id),
 period TEXT NOT NULL,
 items TEXT NOT NULL,
 reason TEXT NOT NULL,
 ends_on TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK(state IN ('SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED')),
 approved_on TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ctr_pay_waivers_firm_idx ON ctr_pay_waivers(subcontractor_id,project_id,state,ends_on);
CREATE INDEX IF NOT EXISTS ctr_pay_waivers_project_idx ON ctr_pay_waivers(project_id,company_id);
CREATE INDEX IF NOT EXISTS ctr_pay_waivers_company_idx ON ctr_pay_waivers(company_id,project_id);
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by)
 VALUES ('CTR_PAY_WAIVER:1','CTR_PAY_WAIVER',1,'[{"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "makerRole", "except": "PM"}, "reason": "The Project Manager asked for it"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance", "when": {"field": "makerRole", "except": "ACCMGR"}, "reason": "Finance asked for it"}]',1,'2026-12-29','migration','2026-12-29','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/sub-labour',group_name,group_order,'Labour and compliance','ctr.labour.view','folder','ff.ctr.p1714',1,45,'2026-12-29','2026-12-29','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/sub-compliance',group_name,group_order,'Monthly compliance','ctr.labour.view','folder','ff.ctr.p1714',0,46,'2026-12-29','2026-12-29','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
