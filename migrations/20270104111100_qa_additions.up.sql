-- ERP-111. The additions of Quality, each behind its own option.
-- The QR label of one cube of a set at one age. The id is what the label says.
CREATE TABLE IF NOT EXISTS qa_cube_labels (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 test_id TEXT NOT NULL REFERENCES qa_cube_tests(id),
 cube_no INTEGER NOT NULL CHECK(cube_no BETWEEN 1 AND 3),
 printed_at TEXT,
 printed_by TEXT REFERENCES iam_users(id),
 prints INTEGER NOT NULL DEFAULT 0 CHECK(prints>=0),
 scanned_at TEXT,
 scanned_by TEXT REFERENCES iam_users(id),
 UNIQUE(test_id,cube_no),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS qa_cube_labels_scope_idx ON qa_cube_labels(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_cube_labels_project_id_idx ON qa_cube_labels(project_id);
CREATE INDEX IF NOT EXISTS qa_cube_labels_printed_by_idx ON qa_cube_labels(printed_by);
CREATE INDEX IF NOT EXISTS qa_cube_labels_scanned_by_idx ON qa_cube_labels(scanned_by);
-- What was read or entered about the weather of a pour. The newest row counts, the older
-- ones stay. Temperatures in thousandths of a degree. The limits are those of that moment.
CREATE TABLE IF NOT EXISTS qa_pour_weather (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 pour_card_id TEXT NOT NULL REFERENCES qa_pour_cards(id),
 source TEXT NOT NULL CHECK(source IN ('FORECAST','MANUAL')),
 from_at TEXT NOT NULL,
 to_at TEXT NOT NULL,
 rain_percent INTEGER CHECK(rain_percent BETWEEN 0 AND 100),
 rain_from TEXT,
 rain_to TEXT,
 least_milli INTEGER CHECK(least_milli BETWEEN -50000 AND 70000),
 most_milli INTEGER CHECK(most_milli BETWEEN -50000 AND 70000),
 limits_json TEXT NOT NULL CHECK(json_valid(limits_json)),
 warnings_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(warnings_json)),
 measures_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(measures_json)),
 joint TEXT,
 reason TEXT,
 reason_by TEXT REFERENCES iam_users(id),
 told_to TEXT REFERENCES iam_users(id),
 told_at TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS qa_pour_weather_card_idx ON qa_pour_weather(pour_card_id,created_at);
CREATE INDEX IF NOT EXISTS qa_pour_weather_scope_idx ON qa_pour_weather(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_pour_weather_project_id_idx ON qa_pour_weather(project_id);
CREATE INDEX IF NOT EXISTS qa_pour_weather_reason_by_idx ON qa_pour_weather(reason_by);
CREATE INDEX IF NOT EXISTS qa_pour_weather_told_to_idx ON qa_pour_weather(told_to);
-- The curing of an element: the cement of its concrete and the days that it is kept wet.
-- Both stay as they were when the pour ended, also when the option changes.
ALTER TABLE qa_pour_cards ADD COLUMN curing_cement TEXT CHECK(curing_cement IN ('OPC','PPC'));
ALTER TABLE qa_pour_cards ADD COLUMN curing_days INTEGER CHECK(curing_days>0);
CREATE TABLE IF NOT EXISTS qa_curing_days (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 pour_card_id TEXT NOT NULL REFERENCES qa_pour_cards(id),
 day TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('RECORDED','MISSED')),
 method TEXT CHECK(method IN ('PONDING','HESSIAN','COMPOUND')),
 note TEXT,
 photo_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(photo_ids_json)),
 recorded_by TEXT REFERENCES iam_users(id),
 recorded_at TEXT,
 told_to TEXT REFERENCES iam_users(id),
 told_at TEXT,
 entered_offline INTEGER NOT NULL DEFAULT 0 CHECK(entered_offline IN (0,1)),
 made_at TEXT,
 UNIQUE(pour_card_id,day),
 CHECK(state='MISSED' OR method IS NOT NULL),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS qa_curing_days_scope_idx ON qa_curing_days(company_id,project_id,day);
CREATE INDEX IF NOT EXISTS qa_curing_days_project_id_idx ON qa_curing_days(project_id);
CREATE INDEX IF NOT EXISTS qa_curing_days_recorded_by_idx ON qa_curing_days(recorded_by);
CREATE INDEX IF NOT EXISTS qa_curing_days_told_to_idx ON qa_curing_days(told_to);
-- Why a planned point went to another day.
ALTER TABLE qa_planned_points ADD COLUMN moved_reason TEXT;
-- The quality audit of a project, one in a month. lines_json: the lines of the day it was
-- begun. A part is the site itself, or the work of one subcontractor.
CREATE TABLE IF NOT EXISTS qa_audits (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 period TEXT NOT NULL CHECK(period GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','FINAL')),
 audited_on TEXT NOT NULL,
 lines_json TEXT NOT NULL CHECK(json_valid(lines_json)),
 finished_at TEXT,
 finished_by TEXT REFERENCES iam_users(id),
 UNIQUE(company_id,reference),
 UNIQUE(company_id,project_id,period),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS qa_audits_project_id_idx ON qa_audits(project_id);
CREATE INDEX IF NOT EXISTS qa_audits_finished_by_idx ON qa_audits(finished_by);
CREATE TABLE IF NOT EXISTS qa_audit_parts (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 audit_id TEXT NOT NULL REFERENCES qa_audits(id),
 subcontractor_id TEXT REFERENCES ctr_subcontractors(id),
 marks_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(marks_json)),
 photo_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(photo_ids_json)),
 score_bp INTEGER CHECK(score_bp BETWEEN 0 AND 10000),
 UNIQUE(audit_id,subcontractor_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS qa_audit_parts_site_idx ON qa_audit_parts(audit_id) WHERE subcontractor_id IS NULL;
CREATE INDEX IF NOT EXISTS qa_audit_parts_scope_idx ON qa_audit_parts(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_audit_parts_project_id_idx ON qa_audit_parts(project_id);
CREATE INDEX IF NOT EXISTS qa_audit_parts_subcontractor_id_idx ON qa_audit_parts(subcontractor_id);
-- What was found: an NCR, or an action with its person and day.
CREATE TABLE IF NOT EXISTS qa_audit_findings (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 part_id TEXT NOT NULL REFERENCES qa_audit_parts(id),
 line_key TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('ACTION','NCR')),
 words TEXT NOT NULL,
 photo_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(photo_ids_json)),
 ncr_id TEXT REFERENCES qa_ncrs(id),
 owner_id TEXT REFERENCES iam_users(id),
 due_on TEXT,
 state TEXT NOT NULL DEFAULT 'OPEN' CHECK(state IN ('OPEN','DONE')),
 evidence TEXT,
 done_photo_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(done_photo_ids_json)),
 done_by TEXT REFERENCES iam_users(id),
 done_at TEXT,
 CHECK((kind='NCR')=(ncr_id IS NOT NULL)),
 CHECK(kind='NCR' OR (owner_id IS NOT NULL AND due_on IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS qa_audit_findings_scope_idx ON qa_audit_findings(company_id,project_id,state);
CREATE INDEX IF NOT EXISTS qa_audit_findings_project_id_idx ON qa_audit_findings(project_id);
CREATE INDEX IF NOT EXISTS qa_audit_findings_part_id_idx ON qa_audit_findings(part_id);
CREATE INDEX IF NOT EXISTS qa_audit_findings_ncr_id_idx ON qa_audit_findings(ncr_id);
CREATE INDEX IF NOT EXISTS qa_audit_findings_owner_id_idx ON qa_audit_findings(owner_id);
CREATE INDEX IF NOT EXISTS qa_audit_findings_done_by_idx ON qa_audit_findings(done_by);
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/qa/curing','Quality',7,'Curing','qa.pour_card.view','work','ff.qa.p2011',1,20,'2027-01-04','2027-01-04','migration','migration'),
('/qa/lookahead','Quality',7,'Inspections of the coming days','qa.report.view','work','ff.qa.p2011',1,21,'2027-01-04','2027-01-04','migration','migration'),
('/qa/element-files','Quality',7,'Element quality files','qa.report.view','work','ff.qa.p2011',1,22,'2027-01-04','2027-01-04','migration','migration'),
('/qa/audits','Quality',7,'Quality audits','qa.report.view','work','ff.qa.p2011',1,23,'2027-01-04','2027-01-04','migration','migration') ON CONFLICT DO NOTHING;
