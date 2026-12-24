CREATE TABLE IF NOT EXISTS core_audit_checks (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,
 deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 checked_on TEXT NOT NULL,ok INTEGER NOT NULL CHECK(ok IN (0,1)),
 UNIQUE(company_id,checked_on)
);
