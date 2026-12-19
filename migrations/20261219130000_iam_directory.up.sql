CREATE TABLE IF NOT EXISTS iam_project_directory (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL, director_id TEXT NOT NULL REFERENCES iam_users(id),
 profit_name TEXT NOT NULL, cost_name TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code), UNIQUE(company_id,project_id)
);
CREATE INDEX IF NOT EXISTS iam_directory_director ON iam_project_directory(director_id);
CREATE INDEX IF NOT EXISTS iam_directory_project ON iam_project_directory(project_id);
CREATE TABLE IF NOT EXISTS iam_designations (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 code TEXT NOT NULL, name TEXT NOT NULL, grade TEXT NOT NULL, level INTEGER NOT NULL CHECK(level>=0),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1, UNIQUE(company_id,code)
);
