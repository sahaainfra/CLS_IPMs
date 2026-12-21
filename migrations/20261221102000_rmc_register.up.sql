CREATE TABLE IF NOT EXISTS rmc_pours(
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),project_id TEXT NOT NULL,
 number TEXT NOT NULL, source_code TEXT NOT NULL,day TEXT NOT NULL,owner_id TEXT NOT NULL REFERENCES iam_users(id),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 title TEXT NOT NULL,grade TEXT NOT NULL,quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 pour_time TEXT, trucks INTEGER, delivered INTEGER, CHECK(trucks IS NULL OR (delivered>=0 AND delivered<=trucks)),
 UNIQUE(company_id,number), UNIQUE(company_id,project_id,source_code),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS rmc_pours_day ON rmc_pours(project_id,company_id,day);
CREATE INDEX IF NOT EXISTS rmc_pours_owner ON rmc_pours(owner_id,company_id);
CREATE TABLE IF NOT EXISTS rmc_batches(
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),project_id TEXT NOT NULL,
 number TEXT NOT NULL, source_code TEXT NOT NULL,day TEXT NOT NULL,owner_id TEXT NOT NULL REFERENCES iam_users(id),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 grade TEXT NOT NULL,quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),cement_variance_milli INTEGER NOT NULL,limit_milli INTEGER NOT NULL CHECK(limit_milli>0),
 UNIQUE(company_id,number), UNIQUE(company_id,project_id,source_code),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS rmc_batches_day ON rmc_batches(project_id,company_id,day);
CREATE INDEX IF NOT EXISTS rmc_batches_owner ON rmc_batches(owner_id,company_id);
CREATE TABLE IF NOT EXISTS rmc_tickets(
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),project_id TEXT NOT NULL,
 number TEXT NOT NULL, source_code TEXT NOT NULL,day TEXT NOT NULL,owner_id TEXT NOT NULL REFERENCES iam_users(id),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 mixer TEXT NOT NULL,grade TEXT NOT NULL,quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),at_site_minutes INTEGER CHECK(at_site_minutes>=0),site_file_id TEXT REFERENCES core_files(id),returned_at TEXT,
 UNIQUE(company_id,number), UNIQUE(company_id,project_id,source_code),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS rmc_tickets_day ON rmc_tickets(project_id,company_id,day);
CREATE INDEX IF NOT EXISTS rmc_tickets_owner ON rmc_tickets(owner_id,company_id);
CREATE INDEX IF NOT EXISTS rmc_ticket_file ON rmc_tickets(site_file_id);
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
SELECT 'ff.rmc.register:'||scope||':'||target,'ff.rmc.register',scope,target,enabled,'20261221102000_rmc_register','2026-12-21','migration','2026-12-21','migration'
FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
WHERE true ON CONFLICT DO NOTHING;
