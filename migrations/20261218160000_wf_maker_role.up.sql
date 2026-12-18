CREATE TABLE IF NOT EXISTS wf_definitions (
  id TEXT PRIMARY KEY, company_id TEXT REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
  deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  chain TEXT NOT NULL,
  revision INTEGER NOT NULL,
  steps TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS wf_definitions_company ON wf_definitions(company_id);
CREATE TABLE IF NOT EXISTS wf_instances (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
  deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  doc_type TEXT NOT NULL,
  doc_id TEXT NOT NULL,
  doc_no TEXT NOT NULL,
  project_id TEXT NOT NULL,
  amount BIGINT NOT NULL,
  context TEXT NOT NULL,
  definition_id TEXT NOT NULL REFERENCES wf_definitions(id),
  submitted_by TEXT NOT NULL,
  maker_name TEXT NOT NULL,
  maker_role_code TEXT,
  maker_designation TEXT,
  cycle INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL,
  UNIQUE(company_id,doc_type,doc_id)
);
CREATE INDEX IF NOT EXISTS wf_instances_company ON wf_instances(company_id);
CREATE TABLE IF NOT EXISTS wf_tasks (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
  deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  instance_id TEXT NOT NULL REFERENCES wf_instances(id),
  cycle INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  role TEXT NOT NULL,
  assignee TEXT,
  due_by TEXT,
  action TEXT,
  comment TEXT,
  UNIQUE(instance_id,cycle,seq)
);
CREATE INDEX IF NOT EXISTS wf_tasks_company ON wf_tasks(company_id);
CREATE TABLE IF NOT EXISTS wf_history (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
  deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  instance_id TEXT NOT NULL REFERENCES wf_instances(id),
  cycle INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  ordinal INTEGER NOT NULL,
  action TEXT NOT NULL,
  comment TEXT,
  actor_name TEXT NOT NULL,
  role TEXT NOT NULL,
  UNIQUE(instance_id,ordinal)
);
CREATE INDEX IF NOT EXISTS wf_history_company ON wf_history(company_id);
CREATE TABLE IF NOT EXISTS wf_matrix (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
  deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  project_id TEXT NOT NULL,
  role TEXT NOT NULL,
  user_id TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS wf_matrix_company ON wf_matrix(company_id);
CREATE TABLE IF NOT EXISTS wf_authority_limits (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
  deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  role TEXT NOT NULL,
  user_id TEXT NOT NULL,
  max_paise BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS wf_authority_limits_company ON wf_authority_limits(company_id);
CREATE TABLE IF NOT EXISTS wf_delegations (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
  deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  role TEXT NOT NULL,
  user_id TEXT NOT NULL,
  delegate_id TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS wf_delegations_company ON wf_delegations(company_id);
CREATE TABLE IF NOT EXISTS wf_outbox (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
  deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  event TEXT NOT NULL,
  payload TEXT NOT NULL,
  delivered_at TEXT
);
CREATE INDEX IF NOT EXISTS wf_outbox_company ON wf_outbox(company_id);
CREATE TABLE IF NOT EXISTS wf_requests (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
  deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  request_key TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  response TEXT NOT NULL,
  UNIQUE(company_id,created_by,request_key)
);
CREATE INDEX IF NOT EXISTS wf_requests_company ON wf_requests(company_id);
CREATE INDEX IF NOT EXISTS wf_instances_definition ON wf_instances(definition_id);
CREATE UNIQUE INDEX IF NOT EXISTS wf_active ON wf_definitions(chain) WHERE active=1 AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS wf_revision ON wf_definitions(chain,revision);
INSERT OR IGNORE INTO wf_definitions(id,created_at,updated_at,created_by,updated_by,chain,revision,active,steps)
VALUES ('STANDARD_PROJECT:1','2026-12-18T16:00:00Z','2026-12-18T16:00:00Z','migration','migration','STANDARD_PROJECT',1,1,'[{"code":"PM","role":"PM","label":"Project Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance"},{"code":"PD","role":"PD","label":"Project Director"},{"code":"DIR","role":"DIR","label":"Director","when":{"field":"amount","min":50000000000},"reason":"Below ₹50 crore"}]');
INSERT OR IGNORE INTO wf_definitions(id,created_at,updated_at,created_by,updated_by,chain,revision,active,steps)
VALUES ('PROJECT_CONTROL:1','2026-12-18T16:00:00Z','2026-12-18T16:00:00Z','migration','migration','PROJECT_CONTROL',1,1,'[{"code":"PCMGR","role":"PCMGR","label":"Project Controls Manager"},{"code":"PM","role":"PM","label":"Project Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance"},{"code":"PD","role":"PD","label":"Project Director"},{"code":"DIR","role":"DIR","label":"Director","when":{"field":"amount","min":50000000000},"reason":"Below ₹50 crore"}]');
INSERT OR IGNORE INTO wf_definitions(id,created_at,updated_at,created_by,updated_by,chain,revision,active,steps)
VALUES ('PLAN_LIGHT:1','2026-12-18T16:00:00Z','2026-12-18T16:00:00Z','migration','migration','PLAN_LIGHT',1,1,'[{"code":"PCMGR","role":"PCMGR","label":"Project Controls Manager"},{"code":"PM","role":"PM","label":"Project Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance","when":{"field":"money","equals":true},"reason":"No money involved"}]');
INSERT OR IGNORE INTO wf_definitions(id,created_at,updated_at,created_by,updated_by,chain,revision,active,steps)
VALUES ('STANDARD_PROJECT_NO_MONEY:1','2026-12-18T16:00:00Z','2026-12-18T16:00:00Z','migration','migration','STANDARD_PROJECT_NO_MONEY',1,1,'[{"code":"PM","role":"PM","label":"Project Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance","when":{"field":"money","equals":true},"reason":"No money involved"},{"code":"PD","role":"PD","label":"Project Director"}]');
INSERT OR IGNORE INTO wf_definitions(id,created_at,updated_at,created_by,updated_by,chain,revision,active,steps)
VALUES ('FIN_MASTER:1','2026-12-18T16:00:00Z','2026-12-18T16:00:00Z','migration','migration','FIN_MASTER',1,1,'[{"code":"FIN","role":"ACCMGR","label":"Accounts Manager","when":{"field":"makerRole","except":"ACCMGR"},"reason":"Accounts Manager generated this document"},{"code":"CFO","role":"CFO","label":"Chief Financial Officer"}]');
INSERT OR IGNORE INTO wf_definitions(id,created_at,updated_at,created_by,updated_by,chain,revision,active,steps)
VALUES ('HR_PAY:1','2026-12-18T16:00:00Z','2026-12-18T16:00:00Z','migration','migration','HR_PAY',1,1,'[{"code":"HRMGR","role":"HRMGR","label":"HR Manager"},{"code":"DIR","role":"DIR","label":"Director"}]');
INSERT OR IGNORE INTO core_feature_flags
  (id, flag, scope, target, enabled, origin, created_at, created_by, updated_at, updated_by)
SELECT flag || ':' || scope || ':' || target, flag, scope, target, enabled,
  '20261218160000_wf_maker_role', '2026-12-18T14:46:25Z', 'migration', '2026-12-18T14:46:25Z', 'migration'
FROM (SELECT 'ff.workflow.protocol' AS flag) AS flags
CROSS JOIN (SELECT 'default' AS scope, '*' AS target, 0 AS enabled
      UNION ALL SELECT 'environment','development',1
      UNION ALL SELECT 'environment','test',1) AS defaults;
