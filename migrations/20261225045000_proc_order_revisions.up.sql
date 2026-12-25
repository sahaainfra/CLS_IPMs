-- What changes an approved order: an amendment, a short close or a cancellation.
CREATE TABLE proc_order_revisions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 order_id TEXT NOT NULL REFERENCES proc_orders(id), kind TEXT NOT NULL CHECK(kind IN ('AMEND','CLOSE','CANCEL')),
 rev_no INTEGER CHECK(rev_no>0), reason_type TEXT, reason TEXT NOT NULL,
 route TEXT NOT NULL CHECK(route IN ('PROC_ORDER','PROC_RELEASE')),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED')),
 amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0), change_paise INTEGER NOT NULL DEFAULT 0,
 data TEXT NOT NULL, gate_result TEXT, gate_words TEXT, decided_on TEXT,
 CHECK((kind='AMEND')=(rev_no IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX proc_order_revisions_company_id_project_id_idx ON proc_order_revisions(company_id,project_id);
CREATE INDEX proc_order_revisions_project_id_idx ON proc_order_revisions(project_id);
CREATE INDEX proc_order_revisions_order_id_idx ON proc_order_revisions(order_id);
CREATE UNIQUE INDEX proc_order_revisions_open_key ON proc_order_revisions(order_id) WHERE state IN ('DRAFT','SUBMITTED','RETURNED') AND deleted_at IS NULL;
INSERT INTO core_revision_reasons(id,company_id,code,label,created_at,updated_at,created_by,updated_by)
SELECT id || ':DATE_CHANGE',id,'DATE_CHANGE','Change a date','2026-12-25T04:50:00Z','2026-12-25T04:50:00Z','migration','migration'
FROM core_companies WHERE deleted_at IS NULL ON CONFLICT(company_id,code) DO NOTHING;
INSERT INTO core_revision_reasons(id,company_id,code,label,created_at,updated_at,created_by,updated_by)
SELECT id || ':TERMS_CHANGE',id,'TERMS_CHANGE','Change the terms','2026-12-25T04:50:00Z','2026-12-25T04:50:00Z','migration','migration'
FROM core_companies WHERE deleted_at IS NULL ON CONFLICT(company_id,code) DO NOTHING;
