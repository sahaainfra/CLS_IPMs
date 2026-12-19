CREATE TABLE IF NOT EXISTS core_capture_records (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL, purpose TEXT NOT NULL REFERENCES core_photo_purposes(code),
 name TEXT NOT NULL, created_by TEXT NOT NULL, updated_by TEXT NOT NULL,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS core_capture_records_project ON core_capture_records(company_id,project_id,purpose);
