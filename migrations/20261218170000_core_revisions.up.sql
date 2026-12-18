CREATE TABLE IF NOT EXISTS core_revision_reasons (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  code TEXT NOT NULL, label TEXT NOT NULL, UNIQUE(company_id,code)
);
CREATE TABLE IF NOT EXISTS core_revisions (
  id INTEGER PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  entity_type TEXT NOT NULL, entity_key TEXT NOT NULL, record_id TEXT NOT NULL,
  rev_no INTEGER NOT NULL CHECK(rev_no >= 0),
  parent_revision_id INTEGER REFERENCES core_revisions(id), project_id TEXT,
  reason_type TEXT NOT NULL, reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('DRAFT','SUBMITTED','RETURNED','APPROVED_IN_FORCE','SUPERSEDED','REJECTED','CANCELLED')),
  workflow_instance_id TEXT REFERENCES wf_instances(id),
  summary_json TEXT NOT NULL DEFAULT '{}', effective_from TEXT, approved_at TEXT, superseded_at TEXT,
  UNIQUE(company_id,entity_type,entity_key,rev_no),
  UNIQUE(company_id,entity_type,record_id),
  FOREIGN KEY(company_id,reason_type) REFERENCES core_revision_reasons(company_id,code),
  CHECK((rev_no=0 AND reason_type='OTHER' AND reason='Baseline') OR (rev_no>0 AND length(trim(reason))>=10))
);
CREATE INDEX IF NOT EXISTS core_rev_parent ON core_revisions(parent_revision_id);
CREATE INDEX IF NOT EXISTS core_rev_project ON core_revisions(project_id);
CREATE INDEX IF NOT EXISTS core_rev_reason ON core_revisions(reason_type);
CREATE UNIQUE INDEX IF NOT EXISTS core_rev_workflow ON core_revisions(workflow_instance_id);
CREATE UNIQUE INDEX IF NOT EXISTS core_rev_open ON core_revisions(company_id,entity_type,entity_key)
  WHERE deleted_at IS NULL AND status IN ('DRAFT','SUBMITTED','RETURNED');
CREATE UNIQUE INDEX IF NOT EXISTS core_rev_current ON core_revisions(company_id,entity_type,entity_key)
  WHERE deleted_at IS NULL AND status='APPROVED_IN_FORCE';
CREATE TABLE IF NOT EXISTS core_revision_lines (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  revision_id INTEGER NOT NULL REFERENCES core_revisions(id), line_key TEXT NOT NULL,
  change_kind TEXT NOT NULL CHECK(change_kind IN ('ADDED','CHANGED','REMOVED')),
  old_json TEXT, new_json TEXT, old_amount BIGINT, new_amount BIGINT
);
CREATE INDEX IF NOT EXISTS core_rev_line_company ON core_revision_lines(company_id);
CREATE INDEX IF NOT EXISTS core_rev_line_parent ON core_revision_lines(revision_id);
CREATE UNIQUE INDEX IF NOT EXISTS core_rev_line_key ON core_revision_lines(revision_id,line_key) WHERE deleted_at IS NULL;

INSERT INTO core_revision_reasons(id,company_id,code,label,created_at,updated_at,created_by,updated_by)
SELECT id || ':RATE_CHANGE',id,'RATE_CHANGE','Change a rate','2026-12-18T17:00:00Z','2026-12-18T17:00:00Z','migration','migration'
FROM core_companies WHERE deleted_at IS NULL ON CONFLICT(company_id,code) DO NOTHING;
INSERT INTO core_revision_reasons(id,company_id,code,label,created_at,updated_at,created_by,updated_by)
SELECT id || ':NEW_ITEM',id,'NEW_ITEM','Add a new item','2026-12-18T17:00:00Z','2026-12-18T17:00:00Z','migration','migration'
FROM core_companies WHERE deleted_at IS NULL ON CONFLICT(company_id,code) DO NOTHING;
INSERT INTO core_revision_reasons(id,company_id,code,label,created_at,updated_at,created_by,updated_by)
SELECT id || ':QTY_CHANGE',id,'QTY_CHANGE','Change a quantity','2026-12-18T17:00:00Z','2026-12-18T17:00:00Z','migration','migration'
FROM core_companies WHERE deleted_at IS NULL ON CONFLICT(company_id,code) DO NOTHING;
INSERT INTO core_revision_reasons(id,company_id,code,label,created_at,updated_at,created_by,updated_by)
SELECT id || ':SCOPE_CHANGE',id,'SCOPE_CHANGE','Scope change','2026-12-18T17:00:00Z','2026-12-18T17:00:00Z','migration','migration'
FROM core_companies WHERE deleted_at IS NULL ON CONFLICT(company_id,code) DO NOTHING;
INSERT INTO core_revision_reasons(id,company_id,code,label,created_at,updated_at,created_by,updated_by)
SELECT id || ':EOT',id,'EOT','Extension of time','2026-12-18T17:00:00Z','2026-12-18T17:00:00Z','migration','migration'
FROM core_companies WHERE deleted_at IS NULL ON CONFLICT(company_id,code) DO NOTHING;
INSERT INTO core_revision_reasons(id,company_id,code,label,created_at,updated_at,created_by,updated_by)
SELECT id || ':RESEQUENCE',id,'RESEQUENCE','Re-sequencing','2026-12-18T17:00:00Z','2026-12-18T17:00:00Z','migration','migration'
FROM core_companies WHERE deleted_at IS NULL ON CONFLICT(company_id,code) DO NOTHING;
INSERT INTO core_revision_reasons(id,company_id,code,label,created_at,updated_at,created_by,updated_by)
SELECT id || ':COST_CODE_MAPPING',id,'COST_CODE_MAPPING','Cost code mapping (total unchanged)','2026-12-18T17:00:00Z','2026-12-18T17:00:00Z','migration','migration'
FROM core_companies WHERE deleted_at IS NULL ON CONFLICT(company_id,code) DO NOTHING;
INSERT INTO core_revision_reasons(id,company_id,code,label,created_at,updated_at,created_by,updated_by)
SELECT id || ':CORRECTION',id,'CORRECTION','Correction','2026-12-18T17:00:00Z','2026-12-18T17:00:00Z','migration','migration'
FROM core_companies WHERE deleted_at IS NULL ON CONFLICT(company_id,code) DO NOTHING;
INSERT INTO core_revision_reasons(id,company_id,code,label,created_at,updated_at,created_by,updated_by)
SELECT id || ':OTHER',id,'OTHER','Other','2026-12-18T17:00:00Z','2026-12-18T17:00:00Z','migration','migration'
FROM core_companies WHERE deleted_at IS NULL ON CONFLICT(company_id,code) DO NOTHING;

INSERT OR IGNORE INTO core_feature_flags
  (id, flag, scope, target, enabled, origin, created_at, created_by, updated_at, updated_by)
SELECT flag || ':' || scope || ':' || target, flag, scope, target, enabled,
  '20261218170000_core_revisions', '2026-12-18T17:00:00Z', 'migration', '2026-12-18T17:00:00Z', 'migration'
FROM (SELECT 'ff.core.revisions' AS flag) AS flags
CROSS JOIN (SELECT 'default' AS scope, '*' AS target, 0 AS enabled
      UNION ALL SELECT 'environment','development',1
      UNION ALL SELECT 'environment','test',1) AS defaults;
