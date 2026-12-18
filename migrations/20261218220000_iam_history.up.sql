CREATE TABLE IF NOT EXISTS iam_password_history (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
 updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 user_id TEXT NOT NULL REFERENCES iam_users(id), password_hash TEXT NOT NULL,
 user_version INTEGER NOT NULL, UNIQUE(user_id,user_version)
);
CREATE INDEX IF NOT EXISTS iam_password_history_company ON iam_password_history(company_id);
CREATE INDEX IF NOT EXISTS iam_password_history_user ON iam_password_history(user_id,user_version);
