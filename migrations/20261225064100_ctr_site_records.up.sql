CREATE TABLE IF NOT EXISTS ctr_site_records (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 subcontractor_id TEXT NOT NULL REFERENCES ctr_subcontractors(id),
 day TEXT NOT NULL, committed INTEGER CHECK(committed>=0), actual INTEGER CHECK(actual>=0),
 open_ncrs TEXT, safety_observations INTEGER CHECK(safety_observations>=0),
 hindrance_days INTEGER CHECK(hindrance_days>=0),
 UNIQUE(company_id,project_id,subcontractor_id,day),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ctr_site_records_project ON ctr_site_records(project_id,company_id);
CREATE INDEX IF NOT EXISTS ctr_site_records_firm ON ctr_site_records(subcontractor_id,day);
CREATE TABLE IF NOT EXISTS ctr_rating_remarks (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 rating_id TEXT NOT NULL REFERENCES ctr_sub_ratings(id), remark TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ctr_rating_remarks_company ON ctr_rating_remarks(company_id);
CREATE INDEX IF NOT EXISTS ctr_rating_remarks_project ON ctr_rating_remarks(project_id);
CREATE INDEX IF NOT EXISTS ctr_rating_remarks_run ON ctr_rating_remarks(rating_id);
