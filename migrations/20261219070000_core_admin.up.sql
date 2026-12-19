CREATE TABLE IF NOT EXISTS core_company_profile (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL UNIQUE REFERENCES core_companies(id),
 logo TEXT NOT NULL, pan TEXT NOT NULL, cin TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS core_setup_requests (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 request_key TEXT NOT NULL, fingerprint TEXT NOT NULL, result TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1, UNIQUE(company_id,created_by,request_key)
);
INSERT INTO wf_definitions(id,created_at,updated_at,created_by,updated_by,chain,revision,active,steps)
VALUES ('CORE_SERIES_ADMIN:1','2026-12-19T07:00:00Z','2026-12-19T07:00:00Z','migration','migration','CORE_SERIES_ADMIN',1,1,'[{"code":"ITADM","role":"ITADM","label":"IT Administrator"}]')
ON CONFLICT(id) DO NOTHING;
