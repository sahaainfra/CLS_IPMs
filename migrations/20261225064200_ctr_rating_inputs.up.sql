CREATE TABLE IF NOT EXISTS ctr_rating_inputs (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 subcontractor_id TEXT NOT NULL REFERENCES ctr_subcontractors(id),
 period TEXT NOT NULL, components TEXT NOT NULL,
 UNIQUE(company_id,project_id,period,subcontractor_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ctr_rating_inputs_project ON ctr_rating_inputs(project_id,period);
CREATE INDEX IF NOT EXISTS ctr_rating_inputs_firm ON ctr_rating_inputs(subcontractor_id,period);
