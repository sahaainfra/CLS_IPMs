-- ERP-109: what the contract asks of quality, and the samples that go outside.
-- The quality rules of a contract, one row for each version. rules_json holds the witness
-- shares, the notice, the agency, the laboratories, what goes outside, the method
-- statements, the registers and the people of the client, each with the note of its clause.
CREATE TABLE IF NOT EXISTS qa_contract_rules (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 revision INTEGER NOT NULL,
 template TEXT,
 rules_json TEXT NOT NULL CHECK(json_valid(rules_json)),
 state TEXT NOT NULL CHECK(state IN ('WAITING','RETURNED','IN_FORCE','REPLACED')),
 reason TEXT NOT NULL,
 sent_back TEXT,
 in_force_on TEXT,
 approved_by TEXT REFERENCES iam_users(id),
 approved_at TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS qa_contract_rules_scope_idx ON qa_contract_rules(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_contract_rules_project_id_idx ON qa_contract_rules(project_id);
CREATE INDEX IF NOT EXISTS qa_contract_rules_approved_by_idx ON qa_contract_rules(approved_by);
CREATE UNIQUE INDEX IF NOT EXISTS qa_contract_rules_force_key ON qa_contract_rules(company_id,project_id) WHERE state='IN_FORCE' AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS qa_contract_rules_open_key ON qa_contract_rules(company_id,project_id) WHERE state IN ('WAITING','RETURNED') AND deleted_at IS NULL;
-- The scanned copies of the registers that went to the client, one for each register and quarter.
CREATE TABLE IF NOT EXISTS qa_register_copies (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 quarter TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('TEST_REGISTER','MAS_REGISTER','HINDRANCE_REGISTER')),
 sent_on TEXT NOT NULL,
 file_id TEXT NOT NULL REFERENCES core_files(id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS qa_register_copies_scope_idx ON qa_register_copies(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_register_copies_project_id_idx ON qa_register_copies(project_id);
CREATE INDEX IF NOT EXISTS qa_register_copies_file_id_idx ON qa_register_copies(file_id);
CREATE UNIQUE INDEX IF NOT EXISTS qa_register_copies_key ON qa_register_copies(company_id,project_id,quarter,kind) WHERE deleted_at IS NULL;
-- The notice of a test or of a sample to the client and the agency: when, where, who is asked,
-- and whether it went in the time of the contract. subject_kind and subject_id name the record.
CREATE TABLE IF NOT EXISTS qa_witness_notices (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 what TEXT NOT NULL CHECK(what IN ('SAMPLE','FIELD_TEST','RECEIPT')),
 subject_kind TEXT NOT NULL CHECK(subject_kind IN ('pour_card','cube_sample','cube_test','lot','test','external','grn')),
 subject_id TEXT NOT NULL,
 title TEXT NOT NULL,
 levels_json TEXT NOT NULL CHECK(json_valid(levels_json)),
 planned_at TEXT NOT NULL,
 place TEXT NOT NULL,
 sent_at TEXT NOT NULL,
 notice_hours INTEGER CHECK(notice_hours>=0),
 in_time INTEGER NOT NULL CHECK(in_time IN (0,1)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS qa_witness_notices_scope_idx ON qa_witness_notices(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_witness_notices_project_id_idx ON qa_witness_notices(project_id);
CREATE UNIQUE INDEX IF NOT EXISTS qa_witness_notices_key ON qa_witness_notices(company_id,what,subject_kind,subject_id) WHERE deleted_at IS NULL;
-- Who witnessed a sample, a test in the site laboratory or a receipt: signed in the portal, or
-- on the paper register, whose scanned page the Quality Manager confirms.
CREATE TABLE IF NOT EXISTS qa_witnesses (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 what TEXT NOT NULL CHECK(what IN ('SAMPLE','FIELD_TEST','RECEIPT')),
 subject_kind TEXT NOT NULL CHECK(subject_kind IN ('pour_card','cube_sample','cube_test','lot','test','external','grn')),
 subject_id TEXT NOT NULL,
 level TEXT NOT NULL,
 person TEXT NOT NULL,
 organisation TEXT,
 witnessed_at TEXT NOT NULL,
 way TEXT NOT NULL CHECK(way IN ('PORTAL','PAPER')),
 evidence_file_id TEXT REFERENCES core_files(id),
 state TEXT NOT NULL CHECK(state IN ('TO_CONFIRM','CONFIRMED','REFUSED')),
 decided_by TEXT REFERENCES iam_users(id),
 decided_at TEXT,
 note TEXT,
 CHECK(way='PORTAL' OR evidence_file_id IS NOT NULL),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS qa_witnesses_scope_idx ON qa_witnesses(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_witnesses_project_id_idx ON qa_witnesses(project_id);
CREATE INDEX IF NOT EXISTS qa_witnesses_evidence_file_id_idx ON qa_witnesses(evidence_file_id);
CREATE INDEX IF NOT EXISTS qa_witnesses_decided_by_idx ON qa_witnesses(decided_by);
CREATE UNIQUE INDEX IF NOT EXISTS qa_witnesses_key ON qa_witnesses(company_id,what,subject_kind,subject_id,level) WHERE state<>'REFUSED' AND deleted_at IS NULL;
-- A sample on its way to an outside laboratory and back. paper: SENT while the approval steps of
-- a sample that has no test of the tracker run.
CREATE TABLE IF NOT EXISTS qa_external_samples (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 title TEXT NOT NULL,
 material TEXT NOT NULL,
 test_asked TEXT NOT NULL,
 pieces INTEGER NOT NULL CHECK(pieces>0),
 piece_unit TEXT NOT NULL,
 element TEXT,
 ncr_id TEXT REFERENCES qa_ncrs(id),
 request_id TEXT REFERENCES qa_test_requests(id),
 laboratory_id TEXT NOT NULL REFERENCES mdm_catalog(id),
 seal_no TEXT NOT NULL,
 sampled_on TEXT NOT NULL,
 stage TEXT NOT NULL DEFAULT 'PACKED' CHECK(stage IN ('PACKED','SENT','AT_LAB','REPORT','CHECKED','APPROVED')),
 paper TEXT NOT NULL DEFAULT 'NONE' CHECK(paper IN ('NONE','SENT')),
 photo_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(photo_ids_json)),
 packed_by TEXT NOT NULL REFERENCES iam_users(id),
 packed_at TEXT NOT NULL,
 sent_by TEXT REFERENCES iam_users(id),
 sent_at TEXT,
 carrier TEXT,
 expected_on TEXT,
 at_lab_by TEXT REFERENCES iam_users(id),
 at_lab_at TEXT,
 lab_receipt TEXT,
 report_by TEXT REFERENCES iam_users(id),
 report_at TEXT,
 report_on TEXT,
 report_no TEXT,
 report_file_id TEXT REFERENCES core_files(id),
 result TEXT,
 passed INTEGER CHECK(passed IN (0,1)),
 checked_by TEXT REFERENCES iam_users(id),
 checked_at TEXT,
 approved_by TEXT REFERENCES iam_users(id),
 approved_at TEXT,
 sent_back TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS qa_external_samples_scope_idx ON qa_external_samples(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_external_samples_project_id_idx ON qa_external_samples(project_id);
CREATE INDEX IF NOT EXISTS qa_external_samples_ncr_id_idx ON qa_external_samples(ncr_id);
CREATE INDEX IF NOT EXISTS qa_external_samples_request_id_idx ON qa_external_samples(request_id);
CREATE INDEX IF NOT EXISTS qa_external_samples_laboratory_id_idx ON qa_external_samples(laboratory_id);
CREATE INDEX IF NOT EXISTS qa_external_samples_packed_by_idx ON qa_external_samples(packed_by);
CREATE INDEX IF NOT EXISTS qa_external_samples_sent_by_idx ON qa_external_samples(sent_by);
CREATE INDEX IF NOT EXISTS qa_external_samples_at_lab_by_idx ON qa_external_samples(at_lab_by);
CREATE INDEX IF NOT EXISTS qa_external_samples_report_by_idx ON qa_external_samples(report_by);
CREATE INDEX IF NOT EXISTS qa_external_samples_report_file_id_idx ON qa_external_samples(report_file_id);
CREATE INDEX IF NOT EXISTS qa_external_samples_checked_by_idx ON qa_external_samples(checked_by);
CREATE INDEX IF NOT EXISTS qa_external_samples_approved_by_idx ON qa_external_samples(approved_by);
CREATE INDEX IF NOT EXISTS qa_external_samples_stage_idx ON qa_external_samples(project_id,stage,expected_on);
-- The tests of the tracker that a sample answers.
CREATE TABLE IF NOT EXISTS qa_external_tests (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 external_id TEXT NOT NULL REFERENCES qa_external_samples(id),
 cube_test_id TEXT REFERENCES qa_cube_tests(id),
 test_id TEXT REFERENCES qa_tests(id),
 CHECK((cube_test_id IS NULL)<>(test_id IS NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS qa_external_tests_scope_idx ON qa_external_tests(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_external_tests_project_id_idx ON qa_external_tests(project_id);
CREATE INDEX IF NOT EXISTS qa_external_tests_external_id_idx ON qa_external_tests(external_id);
CREATE UNIQUE INDEX IF NOT EXISTS qa_external_tests_cube_key ON qa_external_tests(cube_test_id) WHERE cube_test_id IS NOT NULL AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS qa_external_tests_test_key ON qa_external_tests(test_id) WHERE test_id IS NOT NULL AND deleted_at IS NULL;
-- A visit of the third-party quality agency. samples_json: their own numbers with our element or lot.
CREATE TABLE IF NOT EXISTS qa_tpqa_visits (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 visited_on TEXT NOT NULL,
 agency TEXT NOT NULL,
 people TEXT NOT NULL,
 checked TEXT NOT NULL,
 samples_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(samples_json)),
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS qa_tpqa_visits_scope_idx ON qa_tpqa_visits(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_tpqa_visits_project_id_idx ON qa_tpqa_visits(project_id);
-- What the agency found. Our action with photos first, then the Quality Manager closes it, or it
-- becomes an NCR.
CREATE TABLE IF NOT EXISTS qa_tpqa_findings (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 visit_id TEXT NOT NULL REFERENCES qa_tpqa_visits(id),
 finding TEXT NOT NULL,
 place TEXT,
 severity TEXT NOT NULL CHECK(severity IN ('MINOR','SERIOUS')),
 due_on TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'OPEN' CHECK(state IN ('OPEN','ACTED','CLOSED')),
 action TEXT,
 photo_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(photo_ids_json)),
 acted_by TEXT REFERENCES iam_users(id),
 acted_at TEXT,
 closed_by TEXT REFERENCES iam_users(id),
 closed_at TEXT,
 close_note TEXT,
 sent_back TEXT,
 ncr_id TEXT REFERENCES qa_ncrs(id),
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS qa_tpqa_findings_scope_idx ON qa_tpqa_findings(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_tpqa_findings_project_id_idx ON qa_tpqa_findings(project_id);
CREATE INDEX IF NOT EXISTS qa_tpqa_findings_visit_id_idx ON qa_tpqa_findings(visit_id);
CREATE INDEX IF NOT EXISTS qa_tpqa_findings_acted_by_idx ON qa_tpqa_findings(acted_by);
CREATE INDEX IF NOT EXISTS qa_tpqa_findings_closed_by_idx ON qa_tpqa_findings(closed_by);
CREATE INDEX IF NOT EXISTS qa_tpqa_findings_ncr_id_idx ON qa_tpqa_findings(ncr_id);
-- How an activity is done. It counts for the steps of one ITP, everywhere or in one part of the
-- work. client_state: what the Engineer-in-Charge said, in the portal or on paper.
-- maker_id: who writes it. What the client sends back goes on as the next revision.
CREATE TABLE IF NOT EXISTS qa_method_statements (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 0,
 title TEXT NOT NULL,
 itp_reference TEXT NOT NULL,
 wbs_code TEXT,
 body_json TEXT NOT NULL CHECK(json_valid(body_json)),
 maker_id TEXT NOT NULL REFERENCES iam_users(id),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','WITH_CLIENT','APPROVED','REPLACED')),
 sent_back TEXT,
 approved_by TEXT REFERENCES iam_users(id),
 approved_at TEXT,
 client_state TEXT NOT NULL DEFAULT 'NONE' CHECK(client_state IN ('NONE','WAITING','APPROVED','RETURNED')),
 client_by TEXT REFERENCES iam_users(id),
 client_person TEXT,
 client_level TEXT,
 client_at TEXT,
 client_note TEXT,
 client_file_id TEXT REFERENCES core_files(id),
 UNIQUE(company_id,reference,revision),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS qa_method_statements_scope_idx ON qa_method_statements(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_method_statements_project_id_idx ON qa_method_statements(project_id);
CREATE INDEX IF NOT EXISTS qa_method_statements_maker_id_idx ON qa_method_statements(maker_id);
CREATE INDEX IF NOT EXISTS qa_method_statements_approved_by_idx ON qa_method_statements(approved_by);
CREATE INDEX IF NOT EXISTS qa_method_statements_client_by_idx ON qa_method_statements(client_by);
CREATE INDEX IF NOT EXISTS qa_method_statements_client_file_id_idx ON qa_method_statements(client_file_id);
-- A test before covering belongs to a planned point of the ITP.
ALTER TABLE qa_tests ADD COLUMN point_id TEXT REFERENCES qa_planned_points(id);
CREATE INDEX IF NOT EXISTS qa_tests_point_id_idx ON qa_tests(point_id);
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('QA_CONTRACT_RULES:1','QA_CONTRACT_RULES',1,'[{"code": "QCMGR", "role": "QCMGR", "label": "Quality Manager", "when": {"field": "byManager", "equals": false}, "reason": "The Quality Manager asked for it"}, {"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "byLead", "equals": false}, "reason": "The Project Manager asked for it"}]',1,'2027-01-04','migration','2027-01-04','migration'),
('QA_METHOD_STATEMENT:1','QA_METHOD_STATEMENT',1,'[{"code": "QCMGR", "role": "QCMGR", "label": "Quality Manager", "when": {"field": "byManager", "equals": false}, "reason": "The Quality Manager wrote it"}, {"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "byManager", "equals": true}, "reason": "The Quality Manager decides"}]',1,'2027-01-04','migration','2027-01-04','migration'),
('QA_EXTERNAL_SAMPLE:1','QA_EXTERNAL_SAMPLE',1,'[{"code": "QCE", "role": "QCE", "label": "Quality Engineer check"}, {"code": "QCMGR", "role": "QCMGR", "label": "Quality Manager"}]',1,'2027-01-04','migration','2027-01-04','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/qa/external-samples','Quality',7,'External lab samples','qa.external_sample.view','work','ff.qa.p2009',1,16,'2027-01-04','2027-01-04','migration','migration'),
('/qa/method-statements','Quality',7,'Method statements','qa.itp.view','work','ff.qa.p2009',1,17,'2027-01-04','2027-01-04','migration','migration'),
('/qa/tpqa','Quality',7,'Third-party quality (TPQA)','qa.external_sample.view','work','ff.qa.p2009',0,16,'2027-01-04','2027-01-04','migration','migration'),
('/qa/contract-rules','Quality',7,'Contract quality rules','qa.external_sample.view','work','ff.qa.p2009',0,16,'2027-01-04','2027-01-04','migration','migration') ON CONFLICT DO NOTHING;
