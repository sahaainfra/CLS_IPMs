INSERT INTO wf_definitions(id,created_at,updated_at,created_by,updated_by,chain,revision,active,steps)
VALUES('EST_COMMERCIAL:1','2026-12-22','2026-12-22','migration','migration','EST_COMMERCIAL',1,1,'[{"code": "COMMGR", "role": "COMMGR", "label": "Commercial Manager"}, {"code": "PD", "role": "PD", "label": "Project Director"}]') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS est_documents (
 id TEXT PRIMARY KEY,
 company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL,
 owner_id TEXT NOT NULL REFERENCES iam_users(id),
 doc_no TEXT NOT NULL,source_code TEXT NOT NULL,kind TEXT NOT NULL,title TEXT NOT NULL,revision INTEGER NOT NULL,basis_day TEXT NOT NULL,region TEXT NOT NULL,due_on TEXT NOT NULL,
 state TEXT NOT NULL,settings TEXT NOT NULL,direct_paise INTEGER,unit_paise INTEGER,selling_paise INTEGER,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,doc_no)
);
CREATE INDEX IF NOT EXISTS est_documents_company_id_idx ON est_documents(company_id,project_id);
CREATE INDEX IF NOT EXISTS est_documents_project_id_idx ON est_documents(project_id);
CREATE INDEX IF NOT EXISTS est_documents_owner_id_idx ON est_documents(owner_id);
CREATE TABLE IF NOT EXISTS est_resources (
 id TEXT PRIMARY KEY,
 company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL,
 analysis_id TEXT NOT NULL REFERENCES est_documents(id),
 rate_id TEXT REFERENCES mdm_catalog(id),
 label TEXT NOT NULL,unit TEXT NOT NULL,quantity_milli INTEGER NOT NULL,waste_pct_milli INTEGER NOT NULL,rate_paise INTEGER NOT NULL,amount_paise INTEGER NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS est_resources_company_id_idx ON est_resources(company_id,project_id);
CREATE INDEX IF NOT EXISTS est_resources_project_id_idx ON est_resources(project_id);
CREATE INDEX IF NOT EXISTS est_resources_analysis_id_idx ON est_resources(analysis_id);
CREATE INDEX IF NOT EXISTS est_resources_rate_id_idx ON est_resources(rate_id);
CREATE TABLE IF NOT EXISTS est_sections (
 id TEXT PRIMARY KEY,
 company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL,
 estimate_id TEXT NOT NULL REFERENCES est_documents(id),
 code TEXT NOT NULL,title TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,estimate_id,code)
);
CREATE INDEX IF NOT EXISTS est_sections_company_id_idx ON est_sections(company_id,project_id);
CREATE INDEX IF NOT EXISTS est_sections_project_id_idx ON est_sections(project_id);
CREATE INDEX IF NOT EXISTS est_sections_estimate_id_idx ON est_sections(estimate_id);
CREATE TABLE IF NOT EXISTS est_items (
 id TEXT PRIMARY KEY,
 company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL,
 section_id TEXT NOT NULL REFERENCES est_sections(id),
 analysis_id TEXT REFERENCES est_documents(id),
 code TEXT NOT NULL,title TEXT NOT NULL,unit TEXT NOT NULL,quantity_milli INTEGER NOT NULL,client_rate_paise INTEGER,markup_milli INTEGER,rate_paise INTEGER,analysis_revision INTEGER,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,section_id,code)
);
CREATE INDEX IF NOT EXISTS est_items_company_id_idx ON est_items(company_id,project_id);
CREATE INDEX IF NOT EXISTS est_items_project_id_idx ON est_items(project_id);
CREATE INDEX IF NOT EXISTS est_items_section_id_idx ON est_items(section_id);
CREATE INDEX IF NOT EXISTS est_items_analysis_id_idx ON est_items(analysis_id);
CREATE TABLE IF NOT EXISTS est_rate_reviews (
 id TEXT PRIMARY KEY,
 company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL,
 rate_id TEXT NOT NULL REFERENCES mdm_catalog(id),
 owner_id TEXT NOT NULL REFERENCES iam_users(id),
 machine_id TEXT NOT NULL REFERENCES plant_machines(id),
 prior_paise INTEGER NOT NULL,current_paise INTEGER NOT NULL,month TEXT NOT NULL,due_on TEXT NOT NULL,state TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,rate_id,month)
);
CREATE INDEX IF NOT EXISTS est_rate_reviews_company_id_idx ON est_rate_reviews(company_id,project_id);
CREATE INDEX IF NOT EXISTS est_rate_reviews_project_id_idx ON est_rate_reviews(project_id);
CREATE INDEX IF NOT EXISTS est_rate_reviews_rate_id_idx ON est_rate_reviews(rate_id);
CREATE INDEX IF NOT EXISTS est_rate_reviews_owner_id_idx ON est_rate_reviews(owner_id);
CREATE INDEX IF NOT EXISTS est_rate_reviews_machine_id_idx ON est_rate_reviews(machine_id);
