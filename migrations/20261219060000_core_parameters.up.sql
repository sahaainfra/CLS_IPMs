CREATE TABLE IF NOT EXISTS core_parameters (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL, project_id TEXT NOT NULL,
 code TEXT NOT NULL, setting_value TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('Draft','In review','Live')),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(company_id,project_id,code),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS core_parameters_project ON core_parameters(project_id,company_id);
