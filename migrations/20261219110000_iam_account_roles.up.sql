CREATE TABLE IF NOT EXISTS iam_account_roles (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 account_id TEXT NOT NULL UNIQUE REFERENCES iam_project_accounts(id),
 role_group TEXT NOT NULL CHECK(role_group IN ('Site','Office','Partners')),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS iam_account_roles_company ON iam_account_roles(company_id);
