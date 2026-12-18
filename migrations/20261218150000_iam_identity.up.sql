CREATE TABLE IF NOT EXISTS iam_roles (
  id TEXT PRIMARY KEY, company_id TEXT  REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  designation TEXT NOT NULL, scope TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS iam_roles_company ON iam_roles(company_id);
CREATE TABLE IF NOT EXISTS iam_policy (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  min_length INTEGER NOT NULL DEFAULT 8, require_digit INTEGER NOT NULL DEFAULT 1, UNIQUE(company_id)
);
CREATE INDEX IF NOT EXISTS iam_policy_company ON iam_policy(company_id);
CREATE TABLE IF NOT EXISTS iam_users (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  login TEXT NOT NULL UNIQUE, mobile TEXT UNIQUE, email TEXT, name TEXT NOT NULL,
  designation TEXT NOT NULL, language TEXT NOT NULL DEFAULT 'en', password_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0,
  totp TEXT, last_step INTEGER NOT NULL DEFAULT -1, demo INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS iam_users_company ON iam_users(company_id);
CREATE TABLE IF NOT EXISTS iam_assignments (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  user_id TEXT NOT NULL REFERENCES iam_users(id), role_code TEXT NOT NULL REFERENCES iam_roles(id), project_id TEXT, UNIQUE(user_id,role_code,project_id)
);
CREATE INDEX IF NOT EXISTS iam_assignments_company ON iam_assignments(company_id);
CREATE INDEX IF NOT EXISTS iam_assignments_user ON iam_assignments(user_id);
CREATE TABLE IF NOT EXISTS iam_sessions (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  user_id TEXT NOT NULL REFERENCES iam_users(id), expires_at INTEGER NOT NULL, trusted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS iam_sessions_company ON iam_sessions(company_id);
CREATE INDEX IF NOT EXISTS iam_sessions_user ON iam_sessions(user_id);
CREATE TABLE IF NOT EXISTS iam_devices (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  user_id TEXT NOT NULL REFERENCES iam_users(id), pin_hash TEXT NOT NULL, expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS iam_devices_company ON iam_devices(company_id);
CREATE INDEX IF NOT EXISTS iam_devices_user ON iam_devices(user_id);
CREATE TABLE IF NOT EXISTS iam_challenges (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  user_id TEXT NOT NULL REFERENCES iam_users(id), purpose TEXT NOT NULL, proof TEXT NOT NULL, expires_at INTEGER NOT NULL, session_id TEXT, UNIQUE(user_id,purpose)
);
CREATE INDEX IF NOT EXISTS iam_challenges_company ON iam_challenges(company_id);
CREATE INDEX IF NOT EXISTS iam_challenges_user ON iam_challenges(user_id);
CREATE TABLE IF NOT EXISTS iam_backup_codes (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  user_id TEXT NOT NULL REFERENCES iam_users(id), proof TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS iam_backup_codes_company ON iam_backup_codes(company_id);
CREATE INDEX IF NOT EXISTS iam_backup_codes_user ON iam_backup_codes(user_id);
CREATE TABLE IF NOT EXISTS iam_limits (
  id TEXT PRIMARY KEY, company_id TEXT  REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  hits INTEGER NOT NULL, expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS iam_limits_company ON iam_limits(company_id);
CREATE UNIQUE INDEX IF NOT EXISTS iam_company_role ON iam_assignments(user_id, role_code) WHERE project_id IS NULL;
INSERT OR IGNORE INTO iam_roles (id,designation,scope,created_at,created_by,updated_at,updated_by) VALUES
  ('DIR','Director','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('CFO','Chief Financial Officer','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('ACCMGR','Accounts Manager','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('PROCMGR','Procurement Manager','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('COMMGR','Commercial Manager','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('HRMGR','HR and Administration Manager','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('QCMGR','Quality Control Manager','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('PCMGR','Project Controls Manager','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('PD','Project Director','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('PM','Project Manager','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('CM','Construction Manager','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('SE','Site Engineer','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('PMSUP','Plant and Machinery Supervisor','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('SK','Storekeeper','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('SACC','Site Accountant','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('QCE','Quality Control Engineer','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('HSEE','Health, Safety and Environment Engineer','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('ACC','Accounts Officer','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('PCE','Project Control Engineer','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('PLAN','Planning Engineer','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('PAY','HR and Payroll Officer','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('QS','Quantity Surveyor','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('FINEX','Accounts Executive','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('PROCIC','Procurement In-charge','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('MDSTEW','Master Data Steward','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('SYSADM','System Administrator','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('ITADM','IT Administrator','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('BPIC','Batching Plant In-charge','plant','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('PLANTMGR','Plant Manager','plant','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration'),
  ('EST','Estimator','standard','2026-12-18T15:00:00Z','migration','2026-12-18T15:00:00Z','migration');
