-- Quality (Step 20): the options, checklists, inspection and test plans (ITP) with
-- their planned points, requests for inspection with their lines, inspections and
-- answers, pour cards, cube sets with a row for each test age, and laboratory
-- tests. NCRs keep their table and get more columns.
INSERT INTO iam_roles(id,designation,scope,created_at,created_by,updated_at,updated_by) VALUES
('LABTECH','Laboratory Technician','standard','2026-12-31','migration','2026-12-31','migration'),
('CONSULTANT','Client''s Consultant','standard','2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
-- The options of Quality: a value of the company, and one of a project that differs.
CREATE TABLE IF NOT EXISTS qa_options (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 key TEXT NOT NULL,
 value TEXT NOT NULL CHECK(json_valid(value)),
 reason TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The checklist of an inspection. project_id is empty for a standard of the company.
-- lines_json: [{ key, text, kind OK|VALUE, unit, least, most, hold, locked, photo }],
-- values in thousandths. An approved revision is never changed; a new one follows it.
CREATE TABLE IF NOT EXISTS qa_checklists (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 0,
 title TEXT NOT NULL,
 lines_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(lines_json)),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','APPROVED','REPLACED')),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The inspection and test plan of a kind of work in one project. steps_json:
-- [{ no, title, kind, purpose, type, clearsPour, consultant, checklistId }].
CREATE TABLE IF NOT EXISTS qa_itps (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 0,
 title TEXT NOT NULL,
 steps_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(steps_json)),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','APPROVED','REPLACED')),
 sent_back TEXT,
 approved_at TEXT,
 approved_by TEXT REFERENCES iam_users(id),
 UNIQUE(company_id,project_id,reference,revision),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- A step of an approved ITP at one place of the work. sequence is the order of the
-- work at this place, which may differ from the order of the ITP. request_id is
-- the newest request.
CREATE TABLE IF NOT EXISTS qa_planned_points (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 itp_id TEXT NOT NULL REFERENCES qa_itps(id),
 step_no INTEGER NOT NULL,
 sequence INTEGER NOT NULL,
 title TEXT NOT NULL,
 kind TEXT NOT NULL,
 purpose TEXT CHECK(purpose IN ('STEEL','SHUTTERING','CONCRETE')),
 point_type TEXT NOT NULL CHECK(point_type IN ('HOLD','WITNESS','REVIEW','SURVEILLANCE')),
 clears_pour INTEGER NOT NULL DEFAULT 0 CHECK(clears_pour IN (0,1)),
 consultant INTEGER NOT NULL DEFAULT 0 CHECK(consultant IN (0,1)),
 checklist_id TEXT REFERENCES qa_checklists(id),
 wbs_code TEXT NOT NULL,
 activity_id TEXT REFERENCES plan_activities(id),
 location TEXT NOT NULL,
 location_key TEXT NOT NULL,
 elements_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(elements_json)),
 planned_on TEXT,
 state TEXT NOT NULL DEFAULT 'PLANNED' CHECK(state IN ('PLANNED','REQUESTED','DONE','WAIVED')),
 request_id TEXT REFERENCES qa_inspection_requests(id),
 done_at TEXT,
 waived_by TEXT REFERENCES iam_users(id),
 waived_reason TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- A Request for Inspection (RFI). A draft has no number yet: number and date come
-- from the server when it is issued. finalized_at is the end of this attempt.
CREATE TABLE IF NOT EXISTS qa_inspection_requests (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT,
 issued_on TEXT,
 issued_at TEXT,
 point_id TEXT NOT NULL REFERENCES qa_planned_points(id),
 itp_id TEXT NOT NULL REFERENCES qa_itps(id),
 step_no INTEGER NOT NULL,
 point_type TEXT NOT NULL,
 kind TEXT NOT NULL,
 purpose TEXT,
 title TEXT NOT NULL,
 description TEXT,
 wbs_code TEXT NOT NULL,
 budget_line_id TEXT REFERENCES bud_lines(id),
 activity_id TEXT REFERENCES plan_activities(id),
 location TEXT NOT NULL,
 work_item_id TEXT REFERENCES site_work_items(id),
 drawing_refs_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(drawing_refs_json)),
 subcontractor_id TEXT REFERENCES ctr_subcontractors(id),
 work_order_item_id TEXT REFERENCES ctr_work_order_items(id),
 checklist_id TEXT REFERENCES qa_checklists(id),
 checklist_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(checklist_json)),
 requested_for TEXT NOT NULL,
 urgent_reason TEXT,
 photos_required INTEGER NOT NULL DEFAULT 0 CHECK(photos_required>=0),
 photo_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(photo_ids_json)),
 inspector_id TEXT REFERENCES iam_users(id),
 state TEXT NOT NULL CHECK(state IN ('DRAFT','SUBMITTED','INSPECTING','WITNESS','APPROVED','APPROVED_WITH_COMMENTS','REJECTED','CLOSED')),
 result TEXT CHECK(result IN ('APPROVED','APPROVED_WITH_COMMENTS','REJECTED')),
 reason_code TEXT,
 remark TEXT,
 correction TEXT,
 decision_photo_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(decision_photo_ids_json)),
 decided_by TEXT REFERENCES iam_users(id),
 decided_at TEXT,
 geo_distance_m INTEGER CHECK(geo_distance_m>=0),
 finalized_at TEXT,
 finalized_by TEXT REFERENCES iam_users(id),
 reinspection_of_id TEXT REFERENCES qa_inspection_requests(id),
 attempt INTEGER NOT NULL DEFAULT 1 CHECK(attempt>0),
 consultant_state TEXT NOT NULL DEFAULT 'NOT_NEEDED' CHECK(consultant_state IN ('NOT_NEEDED','INVITED','WITNESSED','SIGNED','DECLINED')),
 consultant_by TEXT REFERENCES iam_users(id),
 consultant_at TEXT,
 consultant_note TEXT,
 ncr_id TEXT REFERENCES qa_ncrs(id),
 raised_offline INTEGER NOT NULL DEFAULT 0 CHECK(raised_offline IN (0,1)),
 made_at TEXT,
 UNIQUE(company_id,reference),
 CHECK(state='DRAFT' OR (reference IS NOT NULL AND issued_on IS NOT NULL AND issued_at IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- What a request covers: one line for each element, or one line for the whole place.
-- Each line has its own decision, so that one passing element clears no other.
CREATE TABLE IF NOT EXISTS qa_request_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 request_id TEXT NOT NULL REFERENCES qa_inspection_requests(id),
 point_id TEXT NOT NULL REFERENCES qa_planned_points(id),
 element TEXT NOT NULL DEFAULT '',
 quantity_milli INTEGER CHECK(quantity_milli>=0),
 unit TEXT,
 state TEXT NOT NULL DEFAULT 'OPEN' CHECK(state IN ('OPEN','CLEARED','REJECTED','RETAKEN')),
 decided_at TEXT,
 UNIQUE(request_id,element),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- What the inspector found, line by line of the checklist. It may be filled without
-- signal. The decision itself stands on the request.
CREATE TABLE IF NOT EXISTS qa_inspections (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 request_id TEXT NOT NULL REFERENCES qa_inspection_requests(id),
 inspector_id TEXT NOT NULL REFERENCES iam_users(id),
 state TEXT NOT NULL DEFAULT 'OPEN' CHECK(state IN ('OPEN','DECIDED')),
 drawing_refs_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(drawing_refs_json)),
 started_at TEXT NOT NULL,
 geo_distance_m INTEGER CHECK(geo_distance_m>=0),
 entered_offline INTEGER NOT NULL DEFAULT 0 CHECK(entered_offline IN (0,1)),
 made_at TEXT,
 UNIQUE(request_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- value_milli is in thousandths of the unit of the line.
CREATE TABLE IF NOT EXISTS qa_inspection_answers (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 inspection_id TEXT NOT NULL REFERENCES qa_inspections(id),
 line_key TEXT NOT NULL,
 answer TEXT NOT NULL CHECK(answer IN ('OK','NOT_OK','NA')),
 value_milli INTEGER,
 note TEXT,
 photo_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(photo_ids_json)),
 UNIQUE(inspection_id,line_key),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- No concrete before the OK. Why a card is held is worked out at every read from
-- the points of qa_pour_card_points and is not kept.
CREATE TABLE IF NOT EXISTS qa_pour_cards (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 title TEXT NOT NULL,
 element TEXT,
 grade TEXT NOT NULL,
 volume_milli INTEGER NOT NULL CHECK(volume_milli>0),
 wbs_code TEXT NOT NULL,
 budget_line_id TEXT REFERENCES bud_lines(id),
 activity_id TEXT REFERENCES plan_activities(id),
 location TEXT NOT NULL,
 drawing_refs_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(drawing_refs_json)),
 rmc_requisition_id TEXT REFERENCES rmc_pours(id),
 planned_at TEXT NOT NULL,
 cube_sets_planned INTEGER NOT NULL DEFAULT 0 CHECK(cube_sets_planned>=0),
 checks_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(checks_json)),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RELEASED','POURING','POURED')),
 sent_back TEXT,
 checked_by TEXT REFERENCES iam_users(id),
 checked_at TEXT,
 released_by TEXT REFERENCES iam_users(id),
 released_at TEXT,
 poured_from TEXT,
 poured_to TEXT,
 actual_milli INTEGER CHECK(actual_milli>=0),
 entered_offline INTEGER NOT NULL DEFAULT 0 CHECK(entered_offline IN (0,1)),
 made_at TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The points that must be cleared before this pour.
CREATE TABLE IF NOT EXISTS qa_pour_card_points (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 pour_card_id TEXT NOT NULL REFERENCES qa_pour_cards(id),
 point_id TEXT NOT NULL REFERENCES qa_planned_points(id),
 UNIQUE(pour_card_id,point_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- A cube set, cast at the pour. ticket_id is the delivery ticket of its truck.
CREATE TABLE IF NOT EXISTS qa_cube_samples (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 pour_card_id TEXT REFERENCES qa_pour_cards(id),
 ticket_id TEXT REFERENCES rmc_tickets(id),
 plant_id TEXT REFERENCES rmc_plants(id),
 grade TEXT NOT NULL,
 wbs_code TEXT,
 location TEXT NOT NULL,
 cast_at TEXT NOT NULL,
 photo_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(photo_ids_json)),
 entered_offline INTEGER NOT NULL DEFAULT 0 CHECK(entered_offline IN (0,1)),
 made_at TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- One row for each test age of a set. Strengths are in thousandths of a MPa.
CREATE TABLE IF NOT EXISTS qa_cube_tests (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 sample_id TEXT NOT NULL REFERENCES qa_cube_samples(id),
 age_days INTEGER NOT NULL CHECK(age_days>0),
 due_on TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'PLANNED' CHECK(state IN ('PLANNED','TESTED','CHECKED','APPROVED','MISSED')),
 strengths_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(strengths_json)),
 mean_milli INTEGER CHECK(mean_milli>=0),
 passed INTEGER CHECK(passed IN (0,1)),
 tested_on TEXT,
 tested_by TEXT REFERENCES iam_users(id),
 ncr_id TEXT REFERENCES qa_ncrs(id),
 UNIQUE(sample_id,age_days),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- A test that a laboratory is asked for, at the rate of its order.
CREATE TABLE IF NOT EXISTS qa_test_requests (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 title TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('CORE','CUBE','MATERIAL','OTHER')),
 samples INTEGER NOT NULL DEFAULT 1 CHECK(samples>0),
 ncr_id TEXT REFERENCES qa_ncrs(id),
 laboratory_id TEXT REFERENCES mdm_catalog(id),
 order_id TEXT REFERENCES proc_orders(id),
 wbs_code TEXT,
 cost_head TEXT NOT NULL DEFAULT 'QC-TPT' CHECK(cost_head IN ('QC-LAB','QC-TPT','QC-CON')),
 amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 due_on TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'ORDERED' CHECK(state IN ('ORDERED','DONE','CANCELLED')),
 done_on TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The older NCRs. kind is what went wrong, work_order_id the order that it speaks
-- of. ctr_wo_item_id stays the link that holds every bill line of that item.
ALTER TABLE qa_ncrs ADD COLUMN kind TEXT;
ALTER TABLE qa_ncrs ADD COLUMN found_on TEXT;
ALTER TABLE qa_ncrs ADD COLUMN origin_kind TEXT CHECK(origin_kind IN ('INSPECTION','TEST','AUDIT','CLIENT','OTHER'));
ALTER TABLE qa_ncrs ADD COLUMN origin_id TEXT;
ALTER TABLE qa_ncrs ADD COLUMN wbs_code TEXT;
ALTER TABLE qa_ncrs ADD COLUMN budget_line_id TEXT REFERENCES bud_lines(id);
ALTER TABLE qa_ncrs ADD COLUMN work_order_id TEXT REFERENCES ctr_work_orders(id);
ALTER TABLE qa_ncrs ADD COLUMN drawing_refs_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE qa_ncrs ADD COLUMN responsible_plant_id TEXT REFERENCES rmc_plants(id);
ALTER TABLE qa_ncrs ADD COLUMN disposition TEXT CHECK(disposition IN ('REWORK','REPAIR','USE_AS_IS','REJECT'));
ALTER TABLE qa_ncrs ADD COLUMN cost_owner TEXT CHECK(cost_owner IN ('OURS','SUBCONTRACTOR','SUPPLIER','PLANT'));
ALTER TABLE qa_ncrs ADD COLUMN cost_code TEXT;
ALTER TABLE qa_ncrs ADD COLUMN debit_note_id TEXT REFERENCES ctr_debit_notes(id);
ALTER TABLE qa_ncrs ADD COLUMN posted_cost_paise INTEGER CHECK(posted_cost_paise>=0);
ALTER TABLE qa_ncrs ADD COLUMN rectified_at TEXT;
ALTER TABLE qa_ncrs ADD COLUMN reinspection_id TEXT REFERENCES qa_inspection_requests(id);
ALTER TABLE qa_ncrs ADD COLUMN sent_back TEXT;
ALTER TABLE qa_ncrs ADD COLUMN closed_at TEXT;
CREATE INDEX IF NOT EXISTS qa_options_scope_idx ON qa_options(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_options_project_id_idx ON qa_options(project_id);
CREATE INDEX IF NOT EXISTS qa_checklists_scope_idx ON qa_checklists(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_checklists_project_id_idx ON qa_checklists(project_id);
CREATE INDEX IF NOT EXISTS qa_itps_scope_idx ON qa_itps(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_itps_project_id_idx ON qa_itps(project_id);
CREATE INDEX IF NOT EXISTS qa_itps_approved_by_idx ON qa_itps(approved_by);
CREATE INDEX IF NOT EXISTS qa_planned_points_scope_idx ON qa_planned_points(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_planned_points_project_id_idx ON qa_planned_points(project_id);
CREATE INDEX IF NOT EXISTS qa_planned_points_itp_id_idx ON qa_planned_points(itp_id);
CREATE INDEX IF NOT EXISTS qa_planned_points_checklist_id_idx ON qa_planned_points(checklist_id);
CREATE INDEX IF NOT EXISTS qa_planned_points_activity_id_idx ON qa_planned_points(activity_id);
CREATE INDEX IF NOT EXISTS qa_planned_points_request_id_idx ON qa_planned_points(request_id);
CREATE INDEX IF NOT EXISTS qa_planned_points_waived_by_idx ON qa_planned_points(waived_by);
CREATE INDEX IF NOT EXISTS qa_inspection_requests_scope_idx ON qa_inspection_requests(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_inspection_requests_project_id_idx ON qa_inspection_requests(project_id);
CREATE INDEX IF NOT EXISTS qa_inspection_requests_point_id_idx ON qa_inspection_requests(point_id);
CREATE INDEX IF NOT EXISTS qa_inspection_requests_itp_id_idx ON qa_inspection_requests(itp_id);
CREATE INDEX IF NOT EXISTS qa_inspection_requests_budget_line_id_idx ON qa_inspection_requests(budget_line_id);
CREATE INDEX IF NOT EXISTS qa_inspection_requests_activity_id_idx ON qa_inspection_requests(activity_id);
CREATE INDEX IF NOT EXISTS qa_inspection_requests_work_item_id_idx ON qa_inspection_requests(work_item_id);
CREATE INDEX IF NOT EXISTS qa_inspection_requests_subcontractor_id_idx ON qa_inspection_requests(subcontractor_id);
CREATE INDEX IF NOT EXISTS qa_inspection_requests_work_order_item_id_idx ON qa_inspection_requests(work_order_item_id);
CREATE INDEX IF NOT EXISTS qa_inspection_requests_checklist_id_idx ON qa_inspection_requests(checklist_id);
CREATE INDEX IF NOT EXISTS qa_inspection_requests_inspector_id_idx ON qa_inspection_requests(inspector_id);
CREATE INDEX IF NOT EXISTS qa_inspection_requests_decided_by_idx ON qa_inspection_requests(decided_by);
CREATE INDEX IF NOT EXISTS qa_inspection_requests_finalized_by_idx ON qa_inspection_requests(finalized_by);
CREATE INDEX IF NOT EXISTS qa_inspection_requests_reinspection_of_id_idx ON qa_inspection_requests(reinspection_of_id);
CREATE INDEX IF NOT EXISTS qa_inspection_requests_consultant_by_idx ON qa_inspection_requests(consultant_by);
CREATE INDEX IF NOT EXISTS qa_inspection_requests_ncr_id_idx ON qa_inspection_requests(ncr_id);
CREATE INDEX IF NOT EXISTS qa_request_lines_scope_idx ON qa_request_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_request_lines_project_id_idx ON qa_request_lines(project_id);
CREATE INDEX IF NOT EXISTS qa_request_lines_point_id_idx ON qa_request_lines(point_id);
CREATE INDEX IF NOT EXISTS qa_inspections_scope_idx ON qa_inspections(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_inspections_project_id_idx ON qa_inspections(project_id);
CREATE INDEX IF NOT EXISTS qa_inspections_inspector_id_idx ON qa_inspections(inspector_id);
CREATE INDEX IF NOT EXISTS qa_inspection_answers_scope_idx ON qa_inspection_answers(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_inspection_answers_project_id_idx ON qa_inspection_answers(project_id);
CREATE INDEX IF NOT EXISTS qa_pour_cards_scope_idx ON qa_pour_cards(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_pour_cards_project_id_idx ON qa_pour_cards(project_id);
CREATE INDEX IF NOT EXISTS qa_pour_cards_budget_line_id_idx ON qa_pour_cards(budget_line_id);
CREATE INDEX IF NOT EXISTS qa_pour_cards_activity_id_idx ON qa_pour_cards(activity_id);
CREATE INDEX IF NOT EXISTS qa_pour_cards_rmc_requisition_id_idx ON qa_pour_cards(rmc_requisition_id);
CREATE INDEX IF NOT EXISTS qa_pour_cards_checked_by_idx ON qa_pour_cards(checked_by);
CREATE INDEX IF NOT EXISTS qa_pour_cards_released_by_idx ON qa_pour_cards(released_by);
CREATE INDEX IF NOT EXISTS qa_pour_card_points_scope_idx ON qa_pour_card_points(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_pour_card_points_project_id_idx ON qa_pour_card_points(project_id);
CREATE INDEX IF NOT EXISTS qa_pour_card_points_point_id_idx ON qa_pour_card_points(point_id);
CREATE INDEX IF NOT EXISTS qa_cube_samples_scope_idx ON qa_cube_samples(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_cube_samples_project_id_idx ON qa_cube_samples(project_id);
CREATE INDEX IF NOT EXISTS qa_cube_samples_pour_card_id_idx ON qa_cube_samples(pour_card_id);
CREATE INDEX IF NOT EXISTS qa_cube_samples_ticket_id_idx ON qa_cube_samples(ticket_id);
CREATE INDEX IF NOT EXISTS qa_cube_samples_plant_id_idx ON qa_cube_samples(plant_id);
CREATE INDEX IF NOT EXISTS qa_cube_tests_scope_idx ON qa_cube_tests(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_cube_tests_project_id_idx ON qa_cube_tests(project_id);
CREATE INDEX IF NOT EXISTS qa_cube_tests_tested_by_idx ON qa_cube_tests(tested_by);
CREATE INDEX IF NOT EXISTS qa_cube_tests_ncr_id_idx ON qa_cube_tests(ncr_id);
CREATE INDEX IF NOT EXISTS qa_test_requests_scope_idx ON qa_test_requests(company_id,project_id);
CREATE INDEX IF NOT EXISTS qa_test_requests_project_id_idx ON qa_test_requests(project_id);
CREATE INDEX IF NOT EXISTS qa_test_requests_ncr_id_idx ON qa_test_requests(ncr_id);
CREATE INDEX IF NOT EXISTS qa_test_requests_laboratory_id_idx ON qa_test_requests(laboratory_id);
CREATE INDEX IF NOT EXISTS qa_test_requests_order_id_idx ON qa_test_requests(order_id);
CREATE INDEX IF NOT EXISTS qa_ncrs_budget_line_id_idx ON qa_ncrs(budget_line_id);
CREATE INDEX IF NOT EXISTS qa_ncrs_work_order_id_idx ON qa_ncrs(work_order_id);
CREATE INDEX IF NOT EXISTS qa_ncrs_responsible_plant_id_idx ON qa_ncrs(responsible_plant_id);
CREATE INDEX IF NOT EXISTS qa_ncrs_debit_note_id_idx ON qa_ncrs(debit_note_id);
CREATE INDEX IF NOT EXISTS qa_ncrs_reinspection_id_idx ON qa_ncrs(reinspection_id);
CREATE INDEX IF NOT EXISTS qa_planned_points_due_idx ON qa_planned_points(project_id,state,planned_on);
CREATE INDEX IF NOT EXISTS qa_inspection_requests_state_idx ON qa_inspection_requests(project_id,state,requested_for);
CREATE INDEX IF NOT EXISTS qa_cube_tests_due_idx ON qa_cube_tests(project_id,state,due_on);
-- One value for each level. One step of an ITP at one place. One request at work
-- for each element of a point, also when two people press at the same moment. One
-- open card for a concrete request.
CREATE UNIQUE INDEX IF NOT EXISTS qa_options_key_key ON qa_options(company_id,key,coalesce(project_id,'')) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS qa_checklists_key ON qa_checklists(company_id,coalesce(project_id,''),reference,revision) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS qa_planned_points_place_key ON qa_planned_points(itp_id,step_no,location_key,coalesce(activity_id,'')) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS qa_request_lines_open_key ON qa_request_lines(point_id,element) WHERE state='OPEN' AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS qa_pour_cards_request_key ON qa_pour_cards(rmc_requisition_id) WHERE rmc_requisition_id IS NOT NULL AND deleted_at IS NULL;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.qa.p2001:default:*','ff.qa.p2001','default','*',0,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2001:environment:development','ff.qa.p2001','environment','development',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2001:environment:test','ff.qa.p2001','environment','test',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2002:default:*','ff.qa.p2002','default','*',0,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2002:environment:development','ff.qa.p2002','environment','development',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2002:environment:test','ff.qa.p2002','environment','test',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2003:default:*','ff.qa.p2003','default','*',0,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2003:environment:development','ff.qa.p2003','environment','development',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2003:environment:test','ff.qa.p2003','environment','test',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2004:default:*','ff.qa.p2004','default','*',0,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2004:environment:development','ff.qa.p2004','environment','development',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2004:environment:test','ff.qa.p2004','environment','test',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2005:default:*','ff.qa.p2005','default','*',0,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2005:environment:development','ff.qa.p2005','environment','development',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2005:environment:test','ff.qa.p2005','environment','test',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2006:default:*','ff.qa.p2006','default','*',0,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2006:environment:development','ff.qa.p2006','environment','development',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2006:environment:test','ff.qa.p2006','environment','test',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2007:default:*','ff.qa.p2007','default','*',0,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2007:environment:development','ff.qa.p2007','environment','development',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2007:environment:test','ff.qa.p2007','environment','test',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2008:default:*','ff.qa.p2008','default','*',0,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2008:environment:development','ff.qa.p2008','environment','development',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2008:environment:test','ff.qa.p2008','environment','test',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2009:default:*','ff.qa.p2009','default','*',0,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2009:environment:development','ff.qa.p2009','environment','development',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2009:environment:test','ff.qa.p2009','environment','test',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2010:default:*','ff.qa.p2010','default','*',0,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2010:environment:development','ff.qa.p2010','environment','development',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2010:environment:test','ff.qa.p2010','environment','test',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2011:default:*','ff.qa.p2011','default','*',0,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2011:environment:development','ff.qa.p2011','environment','development',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2011:environment:test','ff.qa.p2011','environment','test',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2012:default:*','ff.qa.p2012','default','*',0,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2012:environment:development','ff.qa.p2012','environment','development',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2012:environment:test','ff.qa.p2012','environment','test',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2013:default:*','ff.qa.p2013','default','*',0,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2013:environment:development','ff.qa.p2013','environment','development',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2013:environment:test','ff.qa.p2013','environment','test',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2014:default:*','ff.qa.p2014','default','*',0,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2014:environment:development','ff.qa.p2014','environment','development',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.qa.p2014:environment:test','ff.qa.p2014','environment','test',1,'20261231110100_qa_foundation','2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
-- Who decides which paper, provisional until ERP-112. The maker never decides the
-- own paper.
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('QA_ITP:1','QA_ITP',1,'[{"code": "QCMGR", "role": "QCMGR", "label": "Quality Manager"}]',1,'2026-12-31','migration','2026-12-31','migration'),
('QA_INSPECTION_REQUEST:1','QA_INSPECTION_REQUEST',1,'[{"code": "QCE", "role": "QCE", "label": "Quality Engineer"}]',1,'2026-12-31','migration','2026-12-31','migration'),
('QA_POUR_CARD:1','QA_POUR_CARD',1,'[{"code": "QCE", "role": "QCE", "label": "Quality Engineer check"}, {"code": "PM", "role": "PM", "label": "Pouring permission of the Project Manager"}]',1,'2026-12-31','migration','2026-12-31','migration'),
('QA_NCR_CLOSURE:1','QA_NCR_CLOSURE',1,'[{"code": "QCMGR", "role": "QCMGR", "label": "Quality Manager"}, {"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "pmClosure", "equals": true}, "reason": "Not Major or Critical, or the option is switched off"}]',1,'2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_signoff_chains(id,report_key,generated_by_role,approved_by_role,authorised_by_role,created_at,created_by,updated_at,updated_by) VALUES ('default-quality','quality','QCE','QCMGR','PM','2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
-- The menu, in the order of the work. A page that a later prompt builds shows only
-- when it is there (src/shared/qaPages.js). The older dashboard becomes Quality KPIs.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/qa/home','Quality',7,'Quality dashboard','qa.home.view','work','ff.qa.p2002',1,11,'2026-12-31','2026-12-31','migration','migration'),
('/qa/portal','Quality',7,'QC portal','qa.portal.view','work','ff.qa.p2006',1,12,'2026-12-31','2026-12-31','migration','migration'),
('/qa/inspection-requests','Quality',7,'Requests for inspection (RFI)','qa.inspection_request.view','work','ff.qa.p2003',1,13,'2026-12-31','2026-12-31','migration','migration'),
('/qa/pour-cards','Quality',7,'Hold points and pour cards','qa.pour_card.view','work','ff.qa.p2005',1,14,'2026-12-31','2026-12-31','migration','migration'),
('/qa/ncrs','Quality',7,'NCR register','qa.ncr.view','work','ff.qa.p2007',1,15,'2026-12-31','2026-12-31','migration','migration'),
('/qa/test-tracker','Quality',7,'Tests and cubes','qa.test.view','work','ff.qa.p2008',1,16,'2026-12-31','2026-12-31','migration','migration'),
('/qa/approvals','Quality',7,'Quality approvals','qa.portal.view','work','ff.qa.p2012',1,17,'2026-12-31','2026-12-31','migration','migration'),
('/qa/reports','Quality',7,'Quality reports','qa.report.view','work','ff.qa.p2013',1,18,'2026-12-31','2026-12-31','migration','migration'),
('/qa/settings','Quality',7,'Quality options','qa.settings.edit','work','ff.qa.p2001',1,19,'2026-12-31','2026-12-31','migration','migration') ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET group_name='More quality pages',label='Quality KPIs',position=60,updated_at='2026-12-31',updated_by='migration' WHERE id='/quality';
