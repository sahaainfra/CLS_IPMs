CREATE TABLE IF NOT EXISTS core_companies (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL, created_by TEXT NOT NULL,
  updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
  deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  name TEXT NOT NULL, address TEXT NOT NULL, gstin TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS core_feature_flags (
  id TEXT PRIMARY KEY, company_id TEXT REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL,
  updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
  deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  flag TEXT NOT NULL, scope TEXT NOT NULL CHECK(scope IN ('default','environment','company')),
  target TEXT NOT NULL, enabled INTEGER NOT NULL CHECK(enabled IN (0,1)), origin TEXT,
  CHECK((scope='company' AND company_id IS NOT NULL AND target=company_id) OR (scope!='company' AND company_id IS NULL)),
  UNIQUE(flag,scope,target)
);
CREATE INDEX IF NOT EXISTS core_feature_flags_company ON core_feature_flags(company_id);
CREATE TABLE IF NOT EXISTS core_demo_records (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL,
  updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
  deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  kind TEXT NOT NULL, payload TEXT NOT NULL, login TEXT UNIQUE, password_hash TEXT
);
CREATE INDEX IF NOT EXISTS core_demo_records_company ON core_demo_records(company_id);
CREATE TABLE IF NOT EXISTS core_audit (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL,
  entity TEXT NOT NULL, record_id TEXT NOT NULL, before_json TEXT, after_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS core_audit_company ON core_audit(company_id);
