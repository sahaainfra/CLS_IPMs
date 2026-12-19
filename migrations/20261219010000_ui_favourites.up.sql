CREATE TABLE IF NOT EXISTS ui_favourites (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 user_id TEXT NOT NULL REFERENCES iam_users(id), paths TEXT NOT NULL, UNIQUE(company_id,user_id)
);
CREATE INDEX IF NOT EXISTS ui_favourites_user ON ui_favourites(user_id);
