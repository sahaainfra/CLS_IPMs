-- A bill or cash entry is not in itself a recognised cost or revenue.
CREATE TABLE IF NOT EXISTS fin_project_ledger (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 reference TEXT NOT NULL, posted_on TEXT NOT NULL, account_head TEXT NOT NULL, account_group TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('REVENUE','COST')), amount_paise INTEGER NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id,reference,account_head,kind)
);
CREATE INDEX IF NOT EXISTS fin_project_ledger_company_id_idx ON fin_project_ledger(company_id);
CREATE INDEX IF NOT EXISTS fin_project_ledger_project_id_idx ON fin_project_ledger(project_id,posted_on);
CREATE TABLE IF NOT EXISTS proj_boq_allocations (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 line_id TEXT NOT NULL REFERENCES proj_boq_lines(id), wbs_id TEXT NOT NULL REFERENCES proj_wbs(id),
 site_id TEXT REFERENCES proj_sites(id), share_bp INTEGER NOT NULL CHECK(share_bp>0 AND share_bp<=10000),
 amount_paise INTEGER NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS proj_boq_allocations_company_id_idx ON proj_boq_allocations(company_id);
CREATE INDEX IF NOT EXISTS proj_boq_allocations_project_id_idx ON proj_boq_allocations(project_id);
CREATE INDEX IF NOT EXISTS proj_boq_allocations_line_id_idx ON proj_boq_allocations(line_id);
CREATE INDEX IF NOT EXISTS proj_boq_allocations_wbs_id_idx ON proj_boq_allocations(wbs_id);
CREATE INDEX IF NOT EXISTS proj_boq_allocations_site_id_idx ON proj_boq_allocations(site_id);
