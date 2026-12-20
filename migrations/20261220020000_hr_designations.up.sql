ALTER TABLE iam_profiles ADD COLUMN designation_id TEXT REFERENCES iam_designations(id);
CREATE INDEX IF NOT EXISTS iam_profile_designation ON iam_profiles(designation_id);
CREATE TABLE IF NOT EXISTS hr_designation_history (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),employee_id TEXT NOT NULL REFERENCES hr_people(id),
 designation_id TEXT NOT NULL REFERENCES iam_designations(id),grade TEXT NOT NULL,level INTEGER NOT NULL,
 from_date TEXT NOT NULL,to_date TEXT,reason TEXT NOT NULL,approved_by TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,
 deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,CHECK(to_date IS NULL OR to_date>=from_date)
);
CREATE INDEX IF NOT EXISTS hr_history_company ON hr_designation_history(company_id);
CREATE INDEX IF NOT EXISTS hr_history_designation ON hr_designation_history(designation_id);
CREATE UNIQUE INDEX IF NOT EXISTS hr_history_open ON hr_designation_history(employee_id) WHERE to_date IS NULL AND deleted_at IS NULL;
