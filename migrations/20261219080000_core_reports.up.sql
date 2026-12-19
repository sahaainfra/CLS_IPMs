CREATE TABLE IF NOT EXISTS core_signoff_chains (
 id TEXT PRIMARY KEY, company_id TEXT REFERENCES core_companies(id),
 report_key TEXT NOT NULL, generated_by_role TEXT NOT NULL REFERENCES iam_roles(id),
 alternate_role TEXT REFERENCES iam_roles(id), approved_by_role TEXT NOT NULL REFERENCES iam_roles(id),
 authorised_by_role TEXT NOT NULL REFERENCES iam_roles(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1, UNIQUE(company_id,report_key)
);
CREATE INDEX IF NOT EXISTS core_chains_company ON core_signoff_chains(company_id);
INSERT INTO core_signoff_chains(id,report_key,generated_by_role,alternate_role,approved_by_role,authorised_by_role,created_at,created_by,updated_at,updated_by)
SELECT 'default-' || report_key,report_key,maker,alternate,reviewer,authority,'2026-12-19T08:00:00Z','migration','2026-12-19T08:00:00Z','migration'
FROM (
 SELECT 'payroll' AS report_key,'PAY' AS maker,CAST(NULL AS TEXT) AS alternate,'HRMGR' AS reviewer,'DIR' AS authority
 UNION ALL SELECT 'hr','HRMGR','PAY','HRMGR','DIR'
 UNION ALL SELECT 'items','SK',NULL,'PROCMGR','DIR'
 UNION ALL SELECT 'purchase','PROCIC',NULL,'PROCMGR','PD'
 UNION ALL SELECT 'projects','PLAN',NULL,'PM','PD'
 UNION ALL SELECT 'billing','QS',NULL,'PM','DIR'
 UNION ALL SELECT 'finance','FINEX',NULL,'ACCMGR','CFO'
) AS defaults WHERE 1=1 ON CONFLICT(id) DO NOTHING;
CREATE TABLE IF NOT EXISTS core_report_signoffs (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 report_key TEXT NOT NULL, period TEXT NOT NULL, project_id TEXT, filters_json TEXT NOT NULL,
 generated_by TEXT NOT NULL REFERENCES iam_users(id), generated_at TEXT NOT NULL,
 approved_by_json TEXT NOT NULL, authorised_by_json TEXT NOT NULL, file_id TEXT REFERENCES core_files(id),
 file_name TEXT NOT NULL, row_count INTEGER NOT NULL CHECK(row_count>=0),
 request_key TEXT NOT NULL, fingerprint TEXT NOT NULL, result_json TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1, UNIQUE(company_id,created_by,request_key)
);
CREATE INDEX IF NOT EXISTS core_report_lookup ON core_report_signoffs(company_id,report_key,period,generated_at);
CREATE INDEX IF NOT EXISTS core_chains_generated_by_role ON core_signoff_chains(generated_by_role);
CREATE INDEX IF NOT EXISTS core_chains_alternate_role ON core_signoff_chains(alternate_role);
CREATE INDEX IF NOT EXISTS core_chains_approved_by_role ON core_signoff_chains(approved_by_role);
CREATE INDEX IF NOT EXISTS core_chains_authorised_by_role ON core_signoff_chains(authorised_by_role);
CREATE INDEX IF NOT EXISTS core_report_user ON core_report_signoffs(generated_by);
CREATE INDEX IF NOT EXISTS core_report_file ON core_report_signoffs(file_id);
