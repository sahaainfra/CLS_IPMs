CREATE TABLE IF NOT EXISTS iam_project_accounts (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL, account_code TEXT NOT NULL, user_id TEXT REFERENCES iam_users(id),
 as_of TEXT NOT NULL, last_sign_in TEXT NOT NULL, two_step INTEGER NOT NULL CHECK(two_step IN (0,1)),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id,account_code), UNIQUE(company_id,project_id,user_id),
 CHECK(last_sign_in<=as_of)
);
CREATE INDEX IF NOT EXISTS iam_project_accounts_user ON iam_project_accounts(user_id);
CREATE INDEX IF NOT EXISTS iam_project_accounts_project ON iam_project_accounts(project_id);
CREATE TABLE IF NOT EXISTS iam_access_requests (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 code TEXT NOT NULL, number TEXT NOT NULL, title TEXT NOT NULL, reference TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('grant','removal','review')), due_on TEXT NOT NULL,
 owner_id TEXT NOT NULL REFERENCES iam_users(id), subject_id TEXT REFERENCES iam_users(id),
 limit_paise INTEGER CHECK(limit_paise>=0), duration_days INTEGER CHECK(duration_days>0),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,code), UNIQUE(company_id,number)
);
CREATE INDEX IF NOT EXISTS iam_access_requests_project ON iam_access_requests(project_id);
CREATE INDEX IF NOT EXISTS iam_access_requests_owner ON iam_access_requests(owner_id);
CREATE INDEX IF NOT EXISTS iam_access_requests_subject ON iam_access_requests(subject_id);
INSERT INTO wf_definitions(id,created_at,updated_at,created_by,updated_by,chain,revision,active,steps)
VALUES ('IAM_ACCESS:1','2026-12-19T10:00:00Z','2026-12-19T10:00:00Z','migration','migration','IAM_ACCESS',1,1,
'[{"code":"PM","role":"PM","label":"Manager"},{"code":"ITADM","role":"ITADM","label":"Admin"}]')
ON CONFLICT(id) DO NOTHING;
