-- Tests of materials and cubes (ERP-108): the test plan of each material, a lot for
-- every receipt, its tests with their stages, the laboratory equipment, and the
-- stages and the details of a cube test.
-- The test plan of a material in one project. A plan stands here only after the
-- Quality Manager has put it in force; before that the page shows an example.
-- lines_json: [{ key, title, standard, frequency LOT|RUN|SOURCE, everyMilli,
-- everyDays, place SITE|LAB, dueDays, values [{ key, label, unit, least, most }],
-- locked, on, later, contract }], figures in thousandths. rules_json: the
-- acceptance of cubes. A change is a new revision; a lot keeps the plan it came with.
CREATE TABLE IF NOT EXISTS qa_test_plans (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 material TEXT NOT NULL,
 title TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 0,
 category_code TEXT,
 item_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(item_ids_json)),
 lines_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(lines_json)),
 rules_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(rules_json)),
 certificate TEXT,
 certificate_accepts INTEGER NOT NULL DEFAULT 0 CHECK(certificate_accepts IN (0,1)),
 window_days INTEGER NOT NULL CHECK(window_days>0),
 state TEXT NOT NULL DEFAULT 'IN_FORCE' CHECK(state IN ('IN_FORCE','REPLACED')),
 reason TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The machines and scales of the site laboratory with their calibration.
CREATE TABLE IF NOT EXISTS qa_lab_equipment (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('COMPRESSION','TENSILE','WEIGHING','SIEVE','OVEN','OTHER')),
 make TEXT,
 serial_no TEXT,
 calibrated_on TEXT NOT NULL,
 valid_to TEXT NOT NULL,
 certificate_no TEXT,
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','RETIRED')),
 CHECK(valid_to>=calibrated_on),
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- One lot for each received line of a material with a test plan. What Stores may
-- do with it stands on the received line (inv_grn_lines.quality_state).
CREATE TABLE IF NOT EXISTS qa_material_lots (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 grn_line_id TEXT NOT NULL REFERENCES inv_grn_lines(id),
 item_id TEXT NOT NULL REFERENCES mdm_items(id),
 plan_id TEXT NOT NULL REFERENCES qa_test_plans(id),
 supplier TEXT NOT NULL DEFAULT '',
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 unit TEXT NOT NULL,
 received_on TEXT NOT NULL,
 brand TEXT,
 batch_no TEXT,
 certificate_no TEXT,
 certificate_file_id TEXT REFERENCES core_files(id),
 state TEXT NOT NULL DEFAULT 'OPEN' CHECK(state IN ('OPEN','ACCEPTED','REJECTED')),
 on_certificate INTEGER NOT NULL DEFAULT 0 CHECK(on_certificate IN (0,1)),
 decided_by TEXT REFERENCES iam_users(id),
 decided_at TEXT,
 reason TEXT,
 next_step TEXT CHECK(next_step IN ('NCR','RETURN')),
 ncr_id TEXT REFERENCES qa_ncrs(id),
 UNIQUE(company_id,reference),
 UNIQUE(grn_line_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- One test of a lot, one that is due by quantity or by days, or the cube sets that
-- a pour should have had. limits_json is a copy of the plan at the time the test was
-- made. After last_on a test without a result is missed. paper: SENT while the
-- approval steps run.
CREATE TABLE IF NOT EXISTS qa_tests (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('LOT','PERIODIC','NOT_CAST')),
 lot_id TEXT REFERENCES qa_material_lots(id),
 plan_id TEXT REFERENCES qa_test_plans(id),
 pour_card_id TEXT REFERENCES qa_pour_cards(id),
 item_id TEXT REFERENCES mdm_items(id),
 material TEXT NOT NULL,
 line_key TEXT NOT NULL,
 title TEXT NOT NULL,
 standard TEXT,
 place TEXT NOT NULL CHECK(place IN ('SITE','LAB')),
 contract INTEGER NOT NULL DEFAULT 0 CHECK(contract IN (0,1)),
 later INTEGER NOT NULL DEFAULT 0 CHECK(later IN (0,1)),
 sets INTEGER NOT NULL DEFAULT 1 CHECK(sets>0),
 counted_milli INTEGER CHECK(counted_milli>=0),
 limits_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(limits_json)),
 due_on TEXT NOT NULL,
 last_on TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'PLANNED' CHECK(state IN ('PLANNED','SAMPLED','SENT','TESTED','CHECKED','APPROVED','MISSED','CANCELLED')),
 paper TEXT NOT NULL DEFAULT 'NONE' CHECK(paper IN ('NONE','SENT')),
 sampled_on TEXT,
 sampled_by TEXT REFERENCES iam_users(id),
 sample_photo_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(sample_photo_ids_json)),
 sent_on TEXT,
 sent_by TEXT REFERENCES iam_users(id),
 laboratory_id TEXT REFERENCES mdm_catalog(id),
 lab_reference TEXT,
 tested_on TEXT,
 tested_by TEXT REFERENCES iam_users(id),
 equipment_id TEXT REFERENCES qa_lab_equipment(id),
 values_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(values_json)),
 passed INTEGER CHECK(passed IN (0,1)),
 report_file_id TEXT REFERENCES core_files(id),
 remark TEXT,
 checked_by TEXT REFERENCES iam_users(id),
 checked_at TEXT,
 approved_by TEXT REFERENCES iam_users(id),
 approved_at TEXT,
 sent_back TEXT,
 missed_reason TEXT,
 ncr_id TEXT REFERENCES qa_ncrs(id),
 UNIQUE(company_id,reference),
 CHECK(kind<>'LOT' OR lot_id IS NOT NULL),
 CHECK(kind<>'NOT_CAST' OR pour_card_id IS NOT NULL),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- A cube test: when it was sent, the cubes one by one as in IS 516, and its steps.
ALTER TABLE qa_cube_tests ADD COLUMN paper TEXT NOT NULL DEFAULT 'NONE' CHECK(paper IN ('NONE','SENT'));
ALTER TABLE qa_cube_tests ADD COLUMN last_on TEXT;
ALTER TABLE qa_cube_tests ADD COLUMN cubes_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE qa_cube_tests ADD COLUMN sent_on TEXT;
ALTER TABLE qa_cube_tests ADD COLUMN sent_by TEXT REFERENCES iam_users(id);
ALTER TABLE qa_cube_tests ADD COLUMN laboratory_id TEXT REFERENCES mdm_catalog(id);
ALTER TABLE qa_cube_tests ADD COLUMN lab_reference TEXT;
ALTER TABLE qa_cube_tests ADD COLUMN equipment_id TEXT REFERENCES qa_lab_equipment(id);
ALTER TABLE qa_cube_tests ADD COLUMN report_file_id TEXT REFERENCES core_files(id);
ALTER TABLE qa_cube_tests ADD COLUMN remark TEXT;
ALTER TABLE qa_cube_tests ADD COLUMN checked_by TEXT REFERENCES iam_users(id);
ALTER TABLE qa_cube_tests ADD COLUMN checked_at TEXT;
ALTER TABLE qa_cube_tests ADD COLUMN approved_by TEXT REFERENCES iam_users(id);
ALTER TABLE qa_cube_tests ADD COLUMN approved_at TEXT;
ALTER TABLE qa_cube_tests ADD COLUMN sent_back TEXT;
ALTER TABLE qa_cube_tests ADD COLUMN missed_reason TEXT;
UPDATE qa_cube_tests SET last_on=date(due_on,'+7 days') WHERE last_on IS NULL;
CREATE INDEX IF NOT EXISTS qa_test_plans_scope_idx ON qa_test_plans(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_test_plans_project_id_idx ON qa_test_plans(project_id);
CREATE INDEX IF NOT EXISTS qa_lab_equipment_scope_idx ON qa_lab_equipment(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_lab_equipment_project_id_idx ON qa_lab_equipment(project_id);
CREATE INDEX IF NOT EXISTS qa_material_lots_scope_idx ON qa_material_lots(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_material_lots_project_id_idx ON qa_material_lots(project_id);
CREATE INDEX IF NOT EXISTS qa_material_lots_item_id_idx ON qa_material_lots(item_id);
CREATE INDEX IF NOT EXISTS qa_material_lots_plan_id_idx ON qa_material_lots(plan_id);
CREATE INDEX IF NOT EXISTS qa_material_lots_certificate_file_id_idx ON qa_material_lots(certificate_file_id);
CREATE INDEX IF NOT EXISTS qa_material_lots_decided_by_idx ON qa_material_lots(decided_by);
CREATE INDEX IF NOT EXISTS qa_material_lots_ncr_id_idx ON qa_material_lots(ncr_id);
CREATE INDEX IF NOT EXISTS qa_tests_scope_idx ON qa_tests(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_tests_project_id_idx ON qa_tests(project_id);
CREATE INDEX IF NOT EXISTS qa_tests_lot_id_idx ON qa_tests(lot_id);
CREATE INDEX IF NOT EXISTS qa_tests_plan_id_idx ON qa_tests(plan_id);
CREATE INDEX IF NOT EXISTS qa_tests_pour_card_id_idx ON qa_tests(pour_card_id);
CREATE INDEX IF NOT EXISTS qa_tests_item_id_idx ON qa_tests(item_id);
CREATE INDEX IF NOT EXISTS qa_tests_sampled_by_idx ON qa_tests(sampled_by);
CREATE INDEX IF NOT EXISTS qa_tests_sent_by_idx ON qa_tests(sent_by);
CREATE INDEX IF NOT EXISTS qa_tests_laboratory_id_idx ON qa_tests(laboratory_id);
CREATE INDEX IF NOT EXISTS qa_tests_tested_by_idx ON qa_tests(tested_by);
CREATE INDEX IF NOT EXISTS qa_tests_equipment_id_idx ON qa_tests(equipment_id);
CREATE INDEX IF NOT EXISTS qa_tests_report_file_id_idx ON qa_tests(report_file_id);
CREATE INDEX IF NOT EXISTS qa_tests_checked_by_idx ON qa_tests(checked_by);
CREATE INDEX IF NOT EXISTS qa_tests_approved_by_idx ON qa_tests(approved_by);
CREATE INDEX IF NOT EXISTS qa_tests_ncr_id_idx ON qa_tests(ncr_id);
CREATE INDEX IF NOT EXISTS qa_cube_tests_sent_by_idx ON qa_cube_tests(sent_by);
CREATE INDEX IF NOT EXISTS qa_cube_tests_laboratory_id_idx ON qa_cube_tests(laboratory_id);
CREATE INDEX IF NOT EXISTS qa_cube_tests_equipment_id_idx ON qa_cube_tests(equipment_id);
CREATE INDEX IF NOT EXISTS qa_cube_tests_report_file_id_idx ON qa_cube_tests(report_file_id);
CREATE INDEX IF NOT EXISTS qa_cube_tests_checked_by_idx ON qa_cube_tests(checked_by);
CREATE INDEX IF NOT EXISTS qa_cube_tests_approved_by_idx ON qa_cube_tests(approved_by);
CREATE INDEX IF NOT EXISTS qa_tests_due_idx ON qa_tests(project_id,state,due_on);
CREATE INDEX IF NOT EXISTS qa_material_lots_day_idx ON qa_material_lots(project_id,received_on);
CREATE UNIQUE INDEX IF NOT EXISTS qa_test_plans_force_key ON qa_test_plans(company_id,project_id,material) WHERE state='IN_FORCE' AND deleted_at IS NULL;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('QA_CUBE_TEST:1','QA_CUBE_TEST',1,'[{"code": "QCE", "role": "QCE", "label": "Quality Engineer check", "when": {"field": "missed", "equals": false}, "reason": "A missed test is closed by the Quality Manager"}, {"code": "QCMGR", "role": "QCMGR", "label": "Quality Manager"}]',1,'2027-01-01','migration','2027-01-01','migration'),
('QA_MATERIAL_TEST:1','QA_MATERIAL_TEST',1,'[{"code": "QCE", "role": "QCE", "label": "Quality Engineer check", "when": {"field": "missed", "equals": false}, "reason": "A missed test is closed by the Quality Manager"}, {"code": "QCMGR", "role": "QCMGR", "label": "Quality Manager"}]',1,'2027-01-01','migration','2027-01-01','migration') ON CONFLICT DO NOTHING;
