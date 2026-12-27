CREATE TABLE IF NOT EXISTS ctr_material_links (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 slip_id TEXT NOT NULL REFERENCES inv_issue_slips(id), work_order_id TEXT NOT NULL REFERENCES ctr_work_orders(id),
 reason TEXT NOT NULL, receiver_name TEXT, receiver_last4 TEXT, code_hash TEXT, code_until TEXT, code_tries INTEGER NOT NULL DEFAULT 0,
 acknowledged_by TEXT, acknowledged_how TEXT, acknowledged_name TEXT, acknowledged_at TEXT, approval_reason TEXT,
 UNIQUE(company_id,slip_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ctr_material_links_company_id ON ctr_material_links(company_id,project_id);
CREATE INDEX IF NOT EXISTS ctr_material_links_project_id ON ctr_material_links(project_id);
CREATE INDEX IF NOT EXISTS ctr_material_links_slip_id ON ctr_material_links(slip_id);
CREATE INDEX IF NOT EXISTS ctr_material_links_work_order_id ON ctr_material_links(work_order_id);
CREATE TABLE IF NOT EXISTS ctr_material_claims (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 issue_line_id TEXT NOT NULL REFERENCES inv_issues(id), work_order_id TEXT NOT NULL REFERENCES ctr_work_orders(id),
 source_id TEXT NOT NULL, source_ref TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('SMR','MRC')),
 amount_paise INTEGER NOT NULL DEFAULT 0, UNIQUE(company_id,issue_line_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ctr_material_claims_company_id ON ctr_material_claims(company_id,project_id);
CREATE INDEX IF NOT EXISTS ctr_material_claims_project_id ON ctr_material_claims(project_id);
CREATE INDEX IF NOT EXISTS ctr_material_claims_issue_line_id ON ctr_material_claims(issue_line_id);
CREATE INDEX IF NOT EXISTS ctr_material_claims_work_order_id ON ctr_material_claims(work_order_id);
CREATE INDEX IF NOT EXISTS ctr_material_claims_source_id ON ctr_material_claims(source_id);
CREATE TABLE IF NOT EXISTS ctr_return_requests (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 issue_line_id TEXT NOT NULL REFERENCES inv_issues(id), quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 due_on TEXT NOT NULL, returned_before INTEGER NOT NULL, moved_at TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ctr_return_requests_company_id ON ctr_return_requests(company_id,project_id);
CREATE INDEX IF NOT EXISTS ctr_return_requests_project_id ON ctr_return_requests(project_id);
CREATE INDEX IF NOT EXISTS ctr_return_requests_issue_line_id ON ctr_return_requests(issue_line_id);
ALTER TABLE ctr_material_accounts ADD COLUMN remark TEXT;
ALTER TABLE ctr_material_accounts ADD COLUMN final INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ctr_material_account_lines ADD COLUMN snapshot TEXT;
ALTER TABLE ctr_material_account_lines ADD COLUMN photo_id TEXT;
ALTER TABLE ctr_material_account_lines ADD COLUMN seen_by TEXT;
ALTER TABLE ctr_wo_free_issue ADD COLUMN scrap_credit_bp INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ctr_wo_free_issue ADD COLUMN replacement_paise INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ctr_wo_free_issue ADD COLUMN per_unit_milli INTEGER;
ALTER TABLE ctr_wo_free_issue ADD COLUMN plant_grade TEXT;
ALTER TABLE inv_issue_slips ADD COLUMN gate_pass_id TEXT REFERENCES inv_gate_passes(id);
CREATE INDEX IF NOT EXISTS inv_issue_gate ON inv_issue_slips(gate_pass_id);
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/material-recons',group_name,group_order,'Material reconciliations','ctr.matrecon.view','folder','ff.ctr.p1712',1,42,'2026-12-27','2026-12-27','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
