-- ERP-104. A request is decided once for all its elements or in parts. Every decision
-- is a row of its own with its evidence, and no later one changes it. finalized_at is
-- the moment when it took effect: with a witness of the client that is the signature.
CREATE TABLE IF NOT EXISTS qa_request_decisions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 request_id TEXT NOT NULL REFERENCES qa_inspection_requests(id),
 no INTEGER NOT NULL CHECK(no>0),
 elements_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(elements_json)),
 result TEXT NOT NULL CHECK(result IN ('APPROVED','APPROVED_WITH_COMMENTS','REJECTED')),
 reason_code TEXT,
 remark TEXT,
 correction TEXT,
 -- The checklist with what was found, as it stood at the decision.
 answers_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(answers_json)),
 -- The drawings that were looked at, when they are not those of the request any more.
 drawing_refs_json TEXT CHECK(drawing_refs_json IS NULL OR json_valid(drawing_refs_json)),
 photo_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(photo_ids_json)),
 decided_by TEXT NOT NULL REFERENCES iam_users(id),
 role_code TEXT,
 started_at TEXT,
 decided_at TEXT NOT NULL,
 geo_distance_m INTEGER CHECK(geo_distance_m>=0),
 -- Minutes after the time that was asked for. Below 0 it was earlier.
 minutes_past INTEGER,
 late INTEGER NOT NULL DEFAULT 0 CHECK(late IN (0,1)),
 ncr_id TEXT REFERENCES qa_ncrs(id),
 finalized_at TEXT,
 UNIQUE(request_id,no),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS qa_request_decisions_scope_idx ON qa_request_decisions(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_request_decisions_project_id_idx ON qa_request_decisions(project_id);
CREATE INDEX IF NOT EXISTS qa_request_decisions_decided_by_idx ON qa_request_decisions(decided_by);
CREATE INDEX IF NOT EXISTS qa_request_decisions_ncr_id_idx ON qa_request_decisions(ncr_id);
ALTER TABLE qa_request_lines ADD COLUMN decision_id TEXT REFERENCES qa_request_decisions(id);
CREATE INDEX IF NOT EXISTS qa_request_lines_decision_id_idx ON qa_request_lines(decision_id);
-- What the inspector keeps next to the checklist until the decision: the photos of the
-- work, a remark, the elements that this look is about, and when this look began.
ALTER TABLE qa_inspections ADD COLUMN photo_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(photo_ids_json));
ALTER TABLE qa_inspections ADD COLUMN remark TEXT;
ALTER TABLE qa_inspections ADD COLUMN elements_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(elements_json));
ALTER TABLE qa_inspections ADD COLUMN look_at TEXT;
-- The step of the ITP lets the Project Manager inspect too.
ALTER TABLE qa_planned_points ADD COLUMN manager INTEGER NOT NULL DEFAULT 0 CHECK(manager IN (0,1));
-- When a request that was not decided in time went up to the Quality Manager.
ALTER TABLE qa_inspection_requests ADD COLUMN escalated_at TEXT;
CREATE INDEX IF NOT EXISTS qa_inspection_requests_open_idx ON qa_inspection_requests(company_id,requested_for) WHERE state IN ('SUBMITTED','INSPECTING') AND escalated_at IS NULL AND deleted_at IS NULL;
-- The decisions that were made before: one for each request, with its own times.
INSERT INTO qa_request_decisions(id,company_id,project_id,created_at,created_by,updated_at,updated_by,request_id,no,elements_json,result,reason_code,remark,correction,answers_json,photo_ids_json,decided_by,role_code,started_at,decided_at,geo_distance_m,minutes_past,ncr_id,finalized_at)
 SELECT 'first:'||r.id,r.company_id,r.project_id,r.decided_at,r.decided_by,r.decided_at,r.decided_by,r.id,1,
  (SELECT json_group_array(l.element) FROM qa_request_lines l WHERE l.request_id=r.id AND l.element<>'' AND l.deleted_at IS NULL),
  r.result,r.reason_code,r.remark,r.correction,
  (SELECT json_group_array(json_object('key',a.line_key,'answer',a.answer,'valueMilli',a.value_milli,'note',a.note,'photoIds',json(a.photo_ids_json))) FROM qa_inspection_answers a JOIN qa_inspections i ON i.id=a.inspection_id WHERE i.request_id=r.id AND a.deleted_at IS NULL),
  r.decision_photo_ids_json,r.decided_by,'QCE',(SELECT i.started_at FROM qa_inspections i WHERE i.request_id=r.id AND i.deleted_at IS NULL),r.decided_at,r.geo_distance_m,
  CAST(round((julianday(r.decided_at)-julianday(r.requested_for))*1440) AS INTEGER),r.ncr_id,r.finalized_at
 FROM qa_inspection_requests r WHERE r.result IS NOT NULL AND r.decided_by IS NOT NULL AND r.decided_at IS NOT NULL AND r.deleted_at IS NULL;
UPDATE qa_request_lines SET decision_id='first:'||request_id WHERE EXISTS (SELECT 1 FROM qa_request_decisions d WHERE d.id='first:'||qa_request_lines.request_id);
-- The Project Manager may take the step where the ITP says so, else the Quality Engineer.
UPDATE wf_definitions SET active=0 WHERE id='QA_INSPECTION_REQUEST:1' AND created_by='migration' AND active=1;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('QA_INSPECTION_REQUEST:2','QA_INSPECTION_REQUEST',2,'[{"code": "QCE", "role": "QCE", "label": "Quality Engineer", "when": {"field": "manager", "equals": false}, "reason": "The ITP lets the Project Manager inspect too"}, {"code": "QCPM", "role": "QCE,PM", "label": "Quality Engineer or Project Manager", "when": {"field": "manager", "equals": true}, "reason": "The ITP asks for the Quality Engineer"}]',0,'2027-01-02','migration','2027-01-02','migration') ON CONFLICT DO NOTHING;
UPDATE wf_definitions SET active=1 WHERE id='QA_INSPECTION_REQUEST:2' AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_definitions d WHERE d.chain=wf_definitions.chain AND d.active=1);
-- The inspection of a request, opened from the request, My work and My day.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/qa/inspection-requests/inspect','Quality',7,'Inspect','qa.inspection.create','work','ff.qa.p2004',0,13,'2027-01-02','2027-01-02','migration','migration') ON CONFLICT DO NOTHING;
