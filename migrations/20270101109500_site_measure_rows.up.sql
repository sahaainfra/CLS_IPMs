-- Daily measurement of the site (ERP-095). The rows stay in site_daily_measures.
-- working_json    the dimensions that the server worked the quantity out from
-- elements_json   the elements of the drawing that were measured
-- checks_json     what the quantity was compared with, and the words it got
-- entered_by      who wrote the figures last: the check goes by this person
ALTER TABLE site_daily_measures ADD COLUMN working_json TEXT CHECK(working_json IS NULL OR json_valid(working_json));
ALTER TABLE site_daily_measures ADD COLUMN elements_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(elements_json));
ALTER TABLE site_daily_measures ADD COLUMN checks_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(checks_json));
ALTER TABLE site_daily_measures ADD COLUMN entered_by TEXT REFERENCES iam_users(id);
CREATE INDEX IF NOT EXISTS site_daily_measures_entered_by_idx ON site_daily_measures(entered_by);
CREATE INDEX IF NOT EXISTS site_daily_measures_day_idx ON site_daily_measures(company_id,project_id,day);
-- The quantities that moved the progress of an activity, each source once. OPENING
-- is what the activity had done before its first quantity came.
CREATE TABLE IF NOT EXISTS plan_quantity_progress (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 activity_id TEXT NOT NULL REFERENCES plan_activities(id),
 day TEXT NOT NULL,
 source TEXT NOT NULL CHECK(source IN ('OPENING','DAILY')),
 source_id TEXT NOT NULL,
 document_no TEXT,
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>=0),
 unit TEXT NOT NULL,
 UNIQUE(company_id,source,source_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS plan_quantity_progress_scope_idx ON plan_quantity_progress(company_id,project_id);
CREATE INDEX IF NOT EXISTS plan_quantity_progress_project_id_idx ON plan_quantity_progress(project_id);
CREATE INDEX IF NOT EXISTS plan_quantity_progress_activity_id_idx ON plan_quantity_progress(activity_id);
