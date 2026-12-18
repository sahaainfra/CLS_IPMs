CREATE TABLE IF NOT EXISTS core_photo_purposes (
  id TEXT PRIMARY KEY, company_id TEXT  REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  code TEXT NOT NULL UNIQUE, label TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS core_photo_purposes_company ON core_photo_purposes(company_id);
CREATE TABLE IF NOT EXISTS core_files (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  name TEXT NOT NULL, mime TEXT NOT NULL, size_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL, project_id TEXT, received_at TEXT NOT NULL,
  request_key TEXT NOT NULL, fingerprint TEXT NOT NULL, scan_status TEXT NOT NULL,
  UNIQUE(company_id,created_by,request_key)
);
CREATE INDEX IF NOT EXISTS core_files_company ON core_files(company_id);
CREATE TABLE IF NOT EXISTS core_file_meta (
  id TEXT UNIQUE NOT NULL, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  file_id TEXT PRIMARY KEY REFERENCES core_files(id), taken_at TEXT,
  lat INTEGER, lng INTEGER, accuracy_m INTEGER, purpose TEXT NOT NULL REFERENCES core_photo_purposes(code),
  project_id TEXT, site_id TEXT, entity_type TEXT, entity_id TEXT, activity_code TEXT, device_id TEXT,
  stamped INTEGER NOT NULL DEFAULT 0 CHECK(stamped IN (0,1)),
  exif_taken_at TEXT, exif_lat INTEGER, exif_lng INTEGER,
  time_mismatch INTEGER NOT NULL DEFAULT 0, gps_mismatch INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS core_file_meta_company ON core_file_meta(company_id);
CREATE TABLE IF NOT EXISTS core_record_files (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  entity_type TEXT NOT NULL, entity_id TEXT NOT NULL,
  file_id TEXT NOT NULL REFERENCES core_files(id), kind TEXT NOT NULL, caption TEXT, removal_reason TEXT,
  request_key TEXT NOT NULL, fingerprint TEXT NOT NULL, UNIQUE(company_id,created_by,request_key)
);
CREATE INDEX IF NOT EXISTS core_record_files_company ON core_record_files(company_id);
CREATE TABLE IF NOT EXISTS core_file_uploads (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  request_key TEXT NOT NULL, descriptor TEXT NOT NULL, byte_offset INTEGER NOT NULL DEFAULT 0,
  file_id TEXT REFERENCES core_files(id), UNIQUE(company_id,created_by,request_key)
);
CREATE INDEX IF NOT EXISTS core_file_uploads_company ON core_file_uploads(company_id);
CREATE TABLE IF NOT EXISTS core_audit_chain (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  audit_id TEXT NOT NULL UNIQUE REFERENCES core_audit(id), seq INTEGER NOT NULL,
  action TEXT NOT NULL, previous_hash TEXT NOT NULL, entry_hash TEXT NOT NULL, UNIQUE(company_id,seq)
);
CREATE INDEX IF NOT EXISTS core_audit_chain_company ON core_audit_chain(company_id);
CREATE INDEX IF NOT EXISTS core_meta_purpose ON core_file_meta(purpose);
CREATE INDEX IF NOT EXISTS core_meta_gallery ON core_file_meta(company_id,project_id,purpose,taken_at);
CREATE INDEX IF NOT EXISTS core_link_file ON core_record_files(file_id);
CREATE INDEX IF NOT EXISTS core_link_entity ON core_record_files(company_id,entity_type,entity_id);
CREATE UNIQUE INDEX IF NOT EXISTS core_live_link ON core_record_files(company_id,entity_type,entity_id,file_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS core_upload_file ON core_file_uploads(file_id);
CREATE INDEX IF NOT EXISTS core_audit_record ON core_audit(company_id,entity,record_id);

INSERT INTO core_photo_purposes(id,code,label,created_at,updated_at,created_by,updated_by) VALUES
  ('GRN','GRN','Material receipt','2026-12-18T18:00:00Z','2026-12-18T18:00:00Z','migration','migration'),
  ('INVOICE','INVOICE','Supplier invoice','2026-12-18T18:00:00Z','2026-12-18T18:00:00Z','migration','migration'),
  ('ID_PROOF','ID_PROOF','ID proof','2026-12-18T18:00:00Z','2026-12-18T18:00:00Z','migration','migration'),
  ('GATE','GATE','Security and gate entry','2026-12-18T18:00:00Z','2026-12-18T18:00:00Z','migration','migration'),
  ('INSPECTION','INSPECTION','Inspection','2026-12-18T18:00:00Z','2026-12-18T18:00:00Z','migration','migration'),
  ('PROGRESS','PROGRESS','Site progress','2026-12-18T18:00:00Z','2026-12-18T18:00:00Z','migration','migration'),
  ('INCIDENT','INCIDENT','Incident','2026-12-18T18:00:00Z','2026-12-18T18:00:00Z','migration','migration'),
  ('MILESTONE','MILESTONE','Milestone','2026-12-18T18:00:00Z','2026-12-18T18:00:00Z','migration','migration'),
  ('DELAY','DELAY','Delay','2026-12-18T18:00:00Z','2026-12-18T18:00:00Z','migration','migration'),
  ('METER','METER','Machine or electricity meter','2026-12-18T18:00:00Z','2026-12-18T18:00:00Z','migration','migration'),
  ('DELIVERY','DELIVERY','Concrete ticket and pour','2026-12-18T18:00:00Z','2026-12-18T18:00:00Z','migration','migration'),
  ('OTHER','OTHER','Other','2026-12-18T18:00:00Z','2026-12-18T18:00:00Z','migration','migration')
ON CONFLICT(code) DO NOTHING;
INSERT OR IGNORE INTO core_feature_flags
  (id, flag, scope, target, enabled, origin, created_at, created_by, updated_at, updated_by)
SELECT flag || ':' || scope || ':' || target, flag, scope, target, enabled,
  '20261218180000_core_file_meta', '2026-12-18T18:00:00Z', 'migration', '2026-12-18T18:00:00Z', 'migration'
FROM (SELECT 'ff.core.files' AS flag) AS flags
CROSS JOIN (SELECT 'default' AS scope, '*' AS target, 0 AS enabled
      UNION ALL SELECT 'environment','development',1
      UNION ALL SELECT 'environment','test',1) AS defaults;
