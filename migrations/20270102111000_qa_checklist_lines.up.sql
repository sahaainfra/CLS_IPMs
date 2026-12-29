-- ERP-110: checklist and test options. A line is switched, added or locked by a
-- change with its reason; a change makes the next version of the list.
-- list_kind and list_ref: a checklist (CL-SHUT), the check before a pour
-- (POUR-CARD) or the test plan of a material (TMT). itp_reference and wbs_code say
-- where a change counts: the steps of one ITP, one part of the work, or everywhere.
-- WAITING runs through the approval QA_CHECKLIST_CHANGE. PROPOSED is an extra line
-- of one inspection: it waits for the word of the Quality Manager and is no paper.
CREATE TABLE IF NOT EXISTS qa_line_settings (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT,
 list_kind TEXT NOT NULL CHECK(list_kind IN ('CHECKLIST','POUR','TEST')),
 list_ref TEXT NOT NULL,
 itp_reference TEXT,
 wbs_code TEXT,
 company_wide INTEGER NOT NULL DEFAULT 0 CHECK(company_wide IN (0,1)),
 action TEXT NOT NULL CHECK(action IN ('ON','OFF','ADD','LOCK','UNLOCK')),
 line_key TEXT,
 line_text TEXT NOT NULL,
 line_json TEXT CHECK(line_json IS NULL OR json_valid(line_json)),
 reason TEXT NOT NULL,
 request_id TEXT REFERENCES qa_inspection_requests(id),
 state TEXT NOT NULL CHECK(state IN ('WAITING','RETURNED','PROPOSED','APPROVED','DISMISSED','WITHDRAWN')),
 sent_back TEXT,
 decided_by TEXT REFERENCES iam_users(id),
 decided_at TEXT,
 list_revision INTEGER,
 CHECK((action='ADD')=(line_json IS NOT NULL)),
 CHECK(action='ADD' OR line_key IS NOT NULL),
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS qa_line_settings_scope_idx ON qa_line_settings(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_line_settings_project_id_idx ON qa_line_settings(project_id);
CREATE INDEX IF NOT EXISTS qa_line_settings_request_id_idx ON qa_line_settings(request_id);
CREATE INDEX IF NOT EXISTS qa_line_settings_decided_by_idx ON qa_line_settings(decided_by);
CREATE INDEX IF NOT EXISTS qa_line_settings_list_idx ON qa_line_settings(company_id,list_kind,list_ref,state);
-- One question about a line at a place at a time.
CREATE UNIQUE INDEX IF NOT EXISTS qa_line_settings_open_key ON qa_line_settings(company_id,project_id,list_kind,list_ref,line_key,coalesce(itp_reference,''),coalesce(wbs_code,'')) WHERE state IN ('WAITING','RETURNED') AND line_key IS NOT NULL AND deleted_at IS NULL;
-- The change that made a version of a list.
ALTER TABLE qa_checklists ADD COLUMN change_id TEXT REFERENCES qa_line_settings(id);
ALTER TABLE qa_test_plans ADD COLUMN change_id TEXT REFERENCES qa_line_settings(id);
CREATE INDEX IF NOT EXISTS qa_checklists_change_id_idx ON qa_checklists(change_id);
CREATE INDEX IF NOT EXISTS qa_test_plans_change_id_idx ON qa_test_plans(change_id);
-- One version of a list in force in a project.
CREATE UNIQUE INDEX IF NOT EXISTS qa_checklists_force_key ON qa_checklists(company_id,coalesce(project_id,''),reference) WHERE state='APPROVED' AND deleted_at IS NULL;
-- The checks of a pour card as they were when it was raised, and what was found.
-- A card without them is older and has the standard checks.
ALTER TABLE qa_pour_cards ADD COLUMN check_lines_json TEXT CHECK(check_lines_json IS NULL OR json_valid(check_lines_json));
ALTER TABLE qa_pour_cards ADD COLUMN check_answers_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(check_answers_json));
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('QA_CHECKLIST_CHANGE:1','QA_CHECKLIST_CHANGE',1,'[{"code": "QCMGR", "role": "QCMGR", "label": "Quality Manager", "when": {"field": "byManager", "equals": false}, "reason": "The Quality Manager asked for it"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "companyWide", "equals": true}, "reason": "Only for this project"}]',1,'2027-01-02','migration','2027-01-02','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/qa/checklists','Quality',7,'Checklists and tests','qa.template.view','work','ff.qa.p2010',1,17,'2027-01-02','2027-01-02','migration','migration') ON CONFLICT DO NOTHING;
