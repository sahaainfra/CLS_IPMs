CREATE TABLE IF NOT EXISTS iam_factor_policy (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL UNIQUE REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
 updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 require_mfa INTEGER NOT NULL DEFAULT 0 CHECK(require_mfa IN (0,1))
);
CREATE INDEX IF NOT EXISTS iam_factor_policy_company ON iam_factor_policy(company_id);
