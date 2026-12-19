CREATE TABLE IF NOT EXISTS msg_media (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL, request_key TEXT NOT NULL,
 file_id TEXT REFERENCES core_files(id), code TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
 updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 CHECK ((file_id IS NULL) <> (code IS NULL)),
 UNIQUE(company_id,created_by,request_key)
);
CREATE INDEX IF NOT EXISTS msg_media_project ON msg_media(company_id,project_id,created_at,id);
CREATE INDEX IF NOT EXISTS msg_media_file ON msg_media(file_id);
