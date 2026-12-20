CREATE TABLE IF NOT EXISTS mdm_items (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),project_id TEXT NOT NULL,
 code TEXT NOT NULL,name TEXT NOT NULL,hsn TEXT,gst_code TEXT,in_use INTEGER NOT NULL CHECK(in_use IN (0,1)),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,
 deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,UNIQUE(company_id,code),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS mdm_items_scope ON mdm_items(project_id,company_id);
CREATE TABLE IF NOT EXISTS mdm_work (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),project_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('request','duplicate','supplier','bank','rate')),
 title TEXT NOT NULL,reference TEXT NOT NULL,due_on TEXT NOT NULL,owner_id TEXT NOT NULL REFERENCES iam_users(id),
 code TEXT,duplicate_code TEXT,gst_checked INTEGER,bank_checked INTEGER,checks_required INTEGER,rate_paise INTEGER,effective_on TEXT,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,
 deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 FOREIGN KEY(company_id,duplicate_code) REFERENCES mdm_items(company_id,code)
);
CREATE INDEX IF NOT EXISTS mdm_work_scope ON mdm_work(project_id,company_id);
CREATE INDEX IF NOT EXISTS mdm_work_owner ON mdm_work(owner_id);
CREATE INDEX IF NOT EXISTS mdm_work_company ON mdm_work(company_id,duplicate_code);
CREATE INDEX IF NOT EXISTS mdm_work_duplicate ON mdm_work(duplicate_code);
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
SELECT 'ff.mdm.register:' || scope || ':' || target,'ff.mdm.register',scope,target,enabled,'mdm_register','2026-12-20','migration','2026-12-20','migration'
FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
WHERE true ON CONFLICT DO NOTHING;
