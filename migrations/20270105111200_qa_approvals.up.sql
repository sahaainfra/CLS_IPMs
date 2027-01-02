-- The approvals of Quality (ERP-112). A Quality Engineer asks to waive a planned point and
-- the Quality Manager decides; the point itself stays as it is until then. What people
-- wrote on a request or an NCR moves to the one record thread, with its mark of an entry
-- without signal; the older tables keep their rows.
CREATE TABLE IF NOT EXISTS qa_waivers (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 point_id TEXT NOT NULL REFERENCES qa_planned_points(id),
 reason TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'WAITING' CHECK(state IN ('WAITING','APPROVED','RETURNED')),
 sent_back TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS qa_waivers_scope_idx ON qa_waivers(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_waivers_project_id_idx ON qa_waivers(project_id);
-- One waiver of a point waits at a time.
CREATE UNIQUE INDEX IF NOT EXISTS qa_waivers_waiting_idx ON qa_waivers(point_id) WHERE state='WAITING' AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS qa_waivers_point_id_idx ON qa_waivers(point_id);
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('QA_POINT_WAIVER:1','QA_POINT_WAIVER',1,'[{"code": "QCMGR", "role": "QCMGR", "label": "Quality Manager"}]',1,'2027-01-05','migration','2027-01-05','migration') ON CONFLICT DO NOTHING;
ALTER TABLE ui_record_comments ADD COLUMN entered_offline INTEGER NOT NULL DEFAULT 0 CHECK(entered_offline IN (0,1));
ALTER TABLE ui_record_comments ADD COLUMN made_at TEXT;
INSERT INTO ui_record_comments(id,company_id,project_id,created_at,created_by,updated_at,updated_by,deleted_at,version,entity_type,entity_id,body,entered_offline,made_at)
 SELECT id,company_id,project_id,created_at,created_by,updated_at,updated_by,deleted_at,version,'qa_inspection_requests',request_id,words,entered_offline,made_at FROM qa_request_comments WHERE true ON CONFLICT DO NOTHING;
INSERT INTO ui_record_comments(id,company_id,project_id,created_at,created_by,updated_at,updated_by,deleted_at,version,entity_type,entity_id,body)
 SELECT id,company_id,project_id,created_at,created_by,updated_at,updated_by,deleted_at,version,'qa_ncrs',ncr_id,words FROM qa_ncr_comments WHERE true ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET permission='qa.home.view' WHERE id='/qa/approvals' AND created_by='migration';
