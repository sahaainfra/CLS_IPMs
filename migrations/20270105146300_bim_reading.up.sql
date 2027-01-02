-- Reading of the model files: the queue, the elements of a version with their
-- quantities, and the report on what a file gives and what it does not give.
CREATE TABLE IF NOT EXISTS bim_jobs (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 version_id TEXT NOT NULL REFERENCES bim_model_versions(id),
 kind TEXT NOT NULL DEFAULT 'CONVERT' CHECK(kind IN ('CONVERT')),
 state TEXT NOT NULL DEFAULT 'WAITING' CHECK(state IN ('WAITING','RUNNING','DONE','FAILED')),
 tries INTEGER NOT NULL DEFAULT 0 CHECK(tries>=0),
 started_at TEXT, finished_at TEXT,
 peak_memory_mb INTEGER,
 message TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The quantities stand in millionths of m3, m2, m and kg, so that a sum of many small
-- parts is not moved by rounding. The faces are raw and only for the measuring rules.
CREATE TABLE IF NOT EXISTS bim_elements (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 version_id TEXT NOT NULL REFERENCES bim_model_versions(id),
 job_id TEXT NOT NULL REFERENCES bim_jobs(id),
 guid TEXT NOT NULL,
 local_id INTEGER NOT NULL,
 category TEXT NOT NULL,
 name TEXT, tag TEXT, storey TEXT, building TEXT, material TEXT,
 type_name TEXT, grade TEXT, size_text TEXT, thickness_mm INTEGER, class_code TEXT, props_json TEXT,
 qty_volume INTEGER, qty_area INTEGER, qty_length INTEGER, qty_weight INTEGER,
 qty_source TEXT NOT NULL CHECK(qty_source IN ('MODEL','SHAPE','NONE')),
 face_side INTEGER, face_bottom INTEGER, face_top INTEGER,
 UNIQUE(version_id,guid),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS bim_version_reports (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 version_id TEXT NOT NULL REFERENCES bim_model_versions(id),
 job_id TEXT NOT NULL REFERENCES bim_jobs(id),
 element_count INTEGER NOT NULL CHECK(element_count>0),
 steel_count INTEGER NOT NULL DEFAULT 0,
 milliseconds INTEGER NOT NULL,
 peak_memory_mb INTEGER,
 report_json TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bim_jobs_scope_idx ON bim_jobs(company_id,project_id);
CREATE INDEX IF NOT EXISTS bim_jobs_project_id_idx ON bim_jobs(project_id);
CREATE INDEX IF NOT EXISTS bim_elements_scope_idx ON bim_elements(company_id,project_id);
CREATE INDEX IF NOT EXISTS bim_elements_project_id_idx ON bim_elements(project_id);
CREATE INDEX IF NOT EXISTS bim_elements_job_id_idx ON bim_elements(job_id);
CREATE INDEX IF NOT EXISTS bim_version_reports_scope_idx ON bim_version_reports(company_id,project_id);
CREATE INDEX IF NOT EXISTS bim_version_reports_project_id_idx ON bim_version_reports(project_id);
CREATE INDEX IF NOT EXISTS bim_version_reports_job_id_idx ON bim_version_reports(job_id);
CREATE INDEX IF NOT EXISTS bim_jobs_version_id_idx ON bim_jobs(version_id);
CREATE INDEX IF NOT EXISTS bim_elements_place_idx ON bim_elements(version_id,storey,category);
-- A file is read once at a time, and a version has one report.
CREATE UNIQUE INDEX IF NOT EXISTS bim_jobs_open_key ON bim_jobs(version_id) WHERE state IN ('WAITING','RUNNING') AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS bim_version_reports_version_key ON bim_version_reports(version_id);
