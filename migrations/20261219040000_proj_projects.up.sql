CREATE TABLE IF NOT EXISTS proj_projects (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  code TEXT NOT NULL, name TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
 updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 number TEXT NOT NULL, client TEXT NOT NULL, place TEXT NOT NULL, work TEXT NOT NULL,
 value_paise INTEGER NOT NULL CHECK(value_paise > 0), start_date TEXT NOT NULL, end_date TEXT NOT NULL,
 done INTEGER NOT NULL CHECK(done BETWEEN 0 AND 100), CHECK(start_date <= end_date), UNIQUE(company_id,number), UNIQUE(company_id,code)
);
CREATE TABLE IF NOT EXISTS proj_wbs (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
 updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 number TEXT NOT NULL, UNIQUE(company_id,number), UNIQUE(company_id,code), FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS proj_wbs_scope ON proj_wbs(project_id,company_id);
CREATE TABLE IF NOT EXISTS proj_sites (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
 updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(company_id,project_id,id), UNIQUE(company_id,code), FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS proj_sites_scope ON proj_sites(project_id,company_id);
CREATE TABLE IF NOT EXISTS proj_stores (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
 updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 site_id TEXT NOT NULL, FOREIGN KEY(company_id,project_id,site_id) REFERENCES proj_sites(company_id,project_id,id), UNIQUE(company_id,code), FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS proj_stores_scope ON proj_stores(project_id,company_id);
CREATE INDEX IF NOT EXISTS proj_stores_site ON proj_stores(site_id,company_id,project_id);
