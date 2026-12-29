-- Safety (Step 21): options, permit types, safety plans, HIRA and JSA, workers with
-- induction, medical check and certificates, toolbox talks, permits to work, the log of
-- the hard gates, scaffolds, equipment and inspections, the penalty schedule, incidents,
-- the client's inspections and penalties, contract clauses, checklist changes and drills.
-- Observations keep their table and get more columns.
INSERT INTO iam_roles(id,designation,scope,created_at,created_by,updated_at,updated_by) VALUES
('HSEMGR','Health, Safety and Environment Manager','standard','2026-12-31','migration','2026-12-31','migration'),
('CLIENTHSE','Client''s Safety Representative','standard','2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
-- The options of Safety: a value of the company, and one of a project that differs.
CREATE TABLE IF NOT EXISTS hse_options (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 key TEXT NOT NULL,
 value TEXT NOT NULL CHECK(json_valid(value)),
 reason TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The permit types of the company. certificates_json: kinds that every worker needs.
-- lines_json: the checklist, [{ key, text, stop, locked }]. conflicts_json: codes that may
-- not run at the same place and time. max_hours is empty where the company set none.
CREATE TABLE IF NOT EXISTS hse_permit_types (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL,
 title TEXT NOT NULL,
 risk TEXT NOT NULL DEFAULT 'NORMAL' CHECK(risk IN ('NORMAL','HIGH')),
 certificates_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(certificates_json)),
 lines_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(lines_json)),
 ppe_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(ppe_json)),
 conflicts_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(conflicts_json)),
 gas_test INTEGER NOT NULL DEFAULT 0 CHECK(gas_test IN (0,1)),
 isolation INTEGER NOT NULL DEFAULT 0 CHECK(isolation IN (0,1)),
 max_hours INTEGER CHECK(max_hours>0),
 UNIQUE(company_id,code),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The safety plan of a project with its emergency details. A new revision follows an
-- approved one. emergency_json: { contacts, hospital, assembly, firstAid, fire }.
CREATE TABLE IF NOT EXISTS hse_plans (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 0,
 title TEXT NOT NULL,
 emergency_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(emergency_json)),
 permit_types_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(permit_types_json)),
 file_id TEXT REFERENCES core_files(id),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','APPROVED','REPLACED')),
 sent_back TEXT,
 approved_at TEXT,
 approved_by TEXT REFERENCES iam_users(id),
 UNIQUE(company_id,project_id,reference,revision),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- Hazards and risks of a kind of work. hazards_json: [{ hazard, controls, likelihood,
-- severity, residualLikelihood, residualSeverity }], each 1 to 5. permit_types_json: the
-- permits that this work needs. The work is an activity, or a WBS code and what is under it.
CREATE TABLE IF NOT EXISTS hse_hira (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 0,
 title TEXT NOT NULL,
 wbs_code TEXT,
 activity_id TEXT REFERENCES plan_activities(id),
 hazards_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(hazards_json)),
 risk INTEGER NOT NULL DEFAULT 0 CHECK(risk BETWEEN 0 AND 25),
 residual INTEGER NOT NULL DEFAULT 0 CHECK(residual BETWEEN 0 AND 25),
 permit_types_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(permit_types_json)),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','APPROVED','REPLACED')),
 sent_back TEXT,
 approved_at TEXT,
 approved_by TEXT REFERENCES iam_users(id),
 UNIQUE(company_id,project_id,reference,revision),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The job safety analysis of a task, step by step, from its HIRA.
CREATE TABLE IF NOT EXISTS hse_jsa (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 hira_id TEXT NOT NULL REFERENCES hse_hira(id),
 title TEXT NOT NULL,
 location TEXT NOT NULL,
 wbs_code TEXT,
 activity_id TEXT REFERENCES plan_activities(id),
 work_item_id TEXT REFERENCES site_work_items(id),
 steps_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(steps_json)),
 drawing_refs_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(drawing_refs_json)),
 high_risk INTEGER NOT NULL DEFAULT 0 CHECK(high_risk IN (0,1)),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','APPROVED','REPLACED')),
 sent_back TEXT,
 approved_at TEXT,
 approved_by TEXT REFERENCES iam_users(id),
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- A worker of a gang, known by the code on the card. subcontractor_id is empty for our own.
CREATE TABLE IF NOT EXISTS hse_workers (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL,
 name TEXT,
 trade TEXT NOT NULL,
 subcontractor_id TEXT REFERENCES ctr_subcontractors(id),
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','REMOVED','LEFT')),
 removed_reason TEXT,
 UNIQUE(company_id,project_id,code),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- A passed safety induction of a worker.
CREATE TABLE IF NOT EXISTS hse_inductions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 worker_id TEXT NOT NULL REFERENCES hse_workers(id),
 held_on TEXT NOT NULL,
 valid_to TEXT NOT NULL CHECK(valid_to>=held_on),
 file_id TEXT REFERENCES core_files(id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- A medical check: only the result and its date, and the permit types that a restricted
-- worker may not do. The findings of the doctor stay outside.
CREATE TABLE IF NOT EXISTS hse_medical_records (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 worker_id TEXT NOT NULL REFERENCES hse_workers(id),
 checked_on TEXT NOT NULL,
 valid_to TEXT NOT NULL CHECK(valid_to>=checked_on),
 result TEXT NOT NULL DEFAULT 'FIT' CHECK(result IN ('FIT','RESTRICTED','UNFIT')),
 not_types_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(not_types_json)),
 file_id TEXT REFERENCES core_files(id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- A certificate or training of a worker with its end.
CREATE TABLE IF NOT EXISTS hse_worker_certs (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 worker_id TEXT NOT NULL REFERENCES hse_workers(id),
 kind TEXT NOT NULL,
 number TEXT,
 issued_by TEXT,
 issued_on TEXT NOT NULL,
 valid_to TEXT NOT NULL CHECK(valid_to>=issued_on),
 file_id TEXT REFERENCES core_files(id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- A toolbox talk. present_count is the head count; workers_json holds who was named.
CREATE TABLE IF NOT EXISTS hse_toolbox_talks (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 topic TEXT NOT NULL,
 location TEXT,
 held_at TEXT NOT NULL,
 subcontractor_id TEXT REFERENCES ctr_subcontractors(id),
 present_count INTEGER NOT NULL CHECK(present_count>0),
 workers_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(workers_json)),
 photo_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(photo_ids_json)),
 entered_offline INTEGER NOT NULL DEFAULT 0 CHECK(entered_offline IN (0,1)),
 made_at TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- An incident from its first report to its closure.
CREATE TABLE IF NOT EXISTS hse_incidents (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 happened_at TEXT NOT NULL,
 kind TEXT NOT NULL DEFAULT 'NEAR_MISS' CHECK(kind IN ('FATALITY','LTI','MEDICAL','FIRST_AID','DANGEROUS','NEAR_MISS')),
 words TEXT NOT NULL,
 location TEXT NOT NULL,
 location_key TEXT NOT NULL,
 wbs_code TEXT,
 subcontractor_id TEXT REFERENCES ctr_subcontractors(id),
 work_order_id TEXT REFERENCES ctr_work_orders(id),
 permit_id TEXT REFERENCES hse_permits(id),
 workers_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(workers_json)),
 first_aid TEXT,
 photo_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(photo_ids_json)),
 state TEXT NOT NULL DEFAULT 'REPORTED' CHECK(state IN ('REPORTED','INVESTIGATING','CLOSURE_REVIEW','CLOSED')),
 investigator_id TEXT REFERENCES iam_users(id),
 cause TEXT,
 lesson TEXT,
 statutory_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(statutory_json)),
 cost_paise INTEGER CHECK(cost_paise>=0),
 posted_cost_paise INTEGER CHECK(posted_cost_paise>=0),
 insurance_claim_ref TEXT,
 sent_back TEXT,
 closed_at TEXT,
 entered_offline INTEGER NOT NULL DEFAULT 0 CHECK(entered_offline IN (0,1)),
 made_at TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- What is done so that it does not happen again.
CREATE TABLE IF NOT EXISTS hse_incident_actions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 incident_id TEXT NOT NULL REFERENCES hse_incidents(id),
 words TEXT NOT NULL,
 owner_id TEXT NOT NULL REFERENCES iam_users(id),
 due_on TEXT NOT NULL,
 done_at TEXT,
 done_note TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- A permit to work. Active and expired follow from the state and the times and are never
-- saved. lines_json is the checklist as it was when the permit was asked for.
CREATE TABLE IF NOT EXISTS hse_permits (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 type_id TEXT NOT NULL REFERENCES hse_permit_types(id),
 type_code TEXT NOT NULL,
 high_risk INTEGER NOT NULL DEFAULT 0 CHECK(high_risk IN (0,1)),
 title TEXT NOT NULL,
 location TEXT NOT NULL,
 location_key TEXT NOT NULL,
 wbs_code TEXT,
 activity_id TEXT REFERENCES plan_activities(id),
 budget_line_id TEXT REFERENCES bud_lines(id),
 work_item_id TEXT REFERENCES site_work_items(id),
 subcontractor_id TEXT REFERENCES ctr_subcontractors(id),
 work_order_id TEXT REFERENCES ctr_work_orders(id),
 jsa_id TEXT REFERENCES hse_jsa(id),
 drawing_refs_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(drawing_refs_json)),
 machine_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(machine_ids_json)),
 scaffold_tags_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(scaffold_tags_json)),
 valid_from TEXT NOT NULL,
 valid_to TEXT NOT NULL CHECK(valid_to>valid_from),
 urgent_reason TEXT,
 state TEXT NOT NULL DEFAULT 'REQUESTED' CHECK(state IN ('REQUESTED','ISSUED','APPROVED','REFUSED','WITHDRAWN','SUSPENDED','HANDED_BACK','CLOSED')),
 supervisor_id TEXT REFERENCES iam_users(id),
 issuer_id TEXT REFERENCES iam_users(id),
 lines_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(lines_json)),
 answers_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(answers_json)),
 gas_tests_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(gas_tests_json)),
 isolations_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(isolations_json)),
 photo_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(photo_ids_json)),
 issue_photo_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(issue_photo_ids_json)),
 close_photo_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(close_photo_ids_json)),
 geo_distance_m INTEGER CHECK(geo_distance_m>=0),
 refused_reason TEXT,
 issued_by TEXT REFERENCES iam_users(id),
 issued_at TEXT,
 authorised_by TEXT REFERENCES iam_users(id),
 authorised_at TEXT,
 suspended_at TEXT,
 suspended_by TEXT REFERENCES iam_users(id),
 suspended_reason TEXT,
 incident_id TEXT REFERENCES hse_incidents(id),
 handback_due_at TEXT,
 handed_back_at TEXT,
 handed_back_by TEXT REFERENCES iam_users(id),
 handback_note TEXT,
 closed_at TEXT,
 closed_by TEXT REFERENCES iam_users(id),
 extensions INTEGER NOT NULL DEFAULT 0 CHECK(extensions>=0),
 raised_offline INTEGER NOT NULL DEFAULT 0 CHECK(raised_offline IN (0,1)),
 made_at TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The workers of a permit. A worker who may not do the work stands here as refused, with why.
CREATE TABLE IF NOT EXISTS hse_permit_workers (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 permit_id TEXT NOT NULL REFERENCES hse_permits(id),
 worker_id TEXT NOT NULL REFERENCES hse_workers(id),
 state TEXT NOT NULL DEFAULT 'NAMED' CHECK(state IN ('NAMED','REFUSED')),
 reason TEXT,
 UNIQUE(permit_id,worker_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- More time for a permit, decided by the same people as the permit.
CREATE TABLE IF NOT EXISTS hse_permit_extensions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 permit_id TEXT NOT NULL REFERENCES hse_permits(id),
 valid_to TEXT NOT NULL,
 reason TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'REQUESTED' CHECK(state IN ('REQUESTED','APPROVED','REFUSED')),
 sent_back TEXT,
 UNIQUE(permit_id,valid_to,created_at),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- Every refusal of a hard gate: who, what and why. It stays although the save was undone.
CREATE TABLE IF NOT EXISTS hse_gate_log (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 at TEXT NOT NULL,
 day TEXT NOT NULL,
 gate TEXT NOT NULL DEFAULT 'REQUEST' CHECK(gate IN ('REQUEST','DECISION','WORK','PERMIT_WORKER','GATE','MACHINE')),
 permit_id TEXT REFERENCES hse_permits(id),
 permit_type TEXT,
 work_item_id TEXT REFERENCES site_work_items(id),
 worker_id TEXT REFERENCES hse_workers(id),
 location TEXT,
 reason TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- A scaffold with the tag of its last inspection. The tag is red when it did not pass, and
-- when green_until is over; that is worked out at every read.
CREATE TABLE IF NOT EXISTS hse_scaffolds (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 tag TEXT NOT NULL,
 location TEXT NOT NULL,
 kind TEXT NOT NULL,
 load_class TEXT,
 erected_by TEXT,
 inspected_at TEXT,
 passed INTEGER NOT NULL DEFAULT 0 CHECK(passed IN (0,1)),
 green_until TEXT,
 removed INTEGER NOT NULL DEFAULT 0 CHECK(removed IN (0,1)),
 UNIQUE(company_id,project_id,tag),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- Safety equipment with its expiry: fire extinguishers, first-aid boxes and the like.
CREATE TABLE IF NOT EXISTS hse_equipment (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 tag TEXT NOT NULL,
 kind TEXT NOT NULL DEFAULT 'OTHER' CHECK(kind IN ('EXTINGUISHER','FIRST_AID_BOX','EYE_WASH','SPILL_KIT','OTHER')),
 location TEXT NOT NULL,
 subcontractor_id TEXT REFERENCES ctr_subcontractors(id),
 expires_on TEXT NOT NULL,
 checked_on TEXT,
 UNIQUE(company_id,project_id,tag),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- An inspection with its answers: a scaffold, equipment or a round of the site.
CREATE TABLE IF NOT EXISTS hse_inspections (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 kind TEXT NOT NULL DEFAULT 'SITE' CHECK(kind IN ('SCAFFOLD','EQUIPMENT','SITE')),
 scaffold_id TEXT REFERENCES hse_scaffolds(id),
 equipment_id TEXT REFERENCES hse_equipment(id),
 location TEXT NOT NULL,
 done_at TEXT NOT NULL,
 passed INTEGER NOT NULL DEFAULT 0 CHECK(passed IN (0,1)),
 answers_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(answers_json)),
 remark TEXT,
 photo_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(photo_ids_json)),
 geo_distance_m INTEGER CHECK(geo_distance_m>=0),
 entered_offline INTEGER NOT NULL DEFAULT 0 CHECK(entered_offline IN (0,1)),
 made_at TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The penalty schedule. project_id is empty for the standard of the company. first, second
-- and third are the amounts by the time it happens; warns: the first time is a warning.
CREATE TABLE IF NOT EXISTS hse_penalty_rules (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 0,
 words TEXT NOT NULL,
 unit TEXT NOT NULL DEFAULT 'DEFAULT' CHECK(unit IN ('DEFAULT','WORKER','DAY','ITEM')),
 warns INTEGER NOT NULL DEFAULT 0 CHECK(warns IN (0,1)),
 first_paise INTEGER NOT NULL CHECK(first_paise>=0),
 second_paise INTEGER NOT NULL CHECK(second_paise>=0),
 third_paise INTEGER NOT NULL CHECK(third_paise>=0),
 demo_rate INTEGER NOT NULL DEFAULT 0 CHECK(demo_rate IN (0,1)),
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','REPLACED')),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- A safety inspection by the client or a third party.
CREATE TABLE IF NOT EXISTS hse_client_inspections (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 kind TEXT NOT NULL DEFAULT 'CLIENT' CHECK(kind IN ('CLIENT','THIRD_PARTY','AUTHORITY','INSURER')),
 firm TEXT NOT NULL,
 inspector TEXT,
 held_on TEXT NOT NULL,
 title TEXT NOT NULL,
 file_id TEXT REFERENCES core_files(id),
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- A finding of such an inspection, open until the inspector accepts its closure.
CREATE TABLE IF NOT EXISTS hse_client_findings (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 inspection_id TEXT NOT NULL REFERENCES hse_client_inspections(id),
 sequence INTEGER NOT NULL,
 words TEXT NOT NULL,
 location TEXT,
 severity TEXT NOT NULL CHECK(severity IN ('LOW','MEDIUM','HIGH','CRITICAL')),
 due_on TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'OPEN' CHECK(state IN ('OPEN','REPLIED','CLOSED')),
 reply TEXT,
 replied_at TEXT,
 replied_by TEXT REFERENCES iam_users(id),
 closed_at TEXT,
 closed_by TEXT REFERENCES iam_users(id),
 closing_note TEXT,
 photo_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(photo_ids_json)),
 UNIQUE(inspection_id,sequence),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- A safety clause of the contract of a project, entered from the contract. An empty title
-- means that nobody entered it yet; the ERP never makes one up.
CREATE TABLE IF NOT EXISTS hse_contract_clauses (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 source TEXT NOT NULL,
 clause_no TEXT NOT NULL,
 title TEXT,
 asks TEXT NOT NULL,
 default_paise INTEGER CHECK(default_paise>=0),
 day_paise INTEGER CHECK(day_paise>=0),
 authority TEXT,
 control TEXT,
 evidence TEXT NOT NULL DEFAULT 'DUE' CHECK(evidence IN ('KEPT','DUE','MISSING')),
 file_id TEXT REFERENCES core_files(id),
 UNIQUE(company_id,project_id,source,clause_no),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- A penalty that the client puts on us, and whether it goes on to the subcontractor.
CREATE TABLE IF NOT EXISTS hse_client_penalties (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 notice_no TEXT,
 notice_on TEXT NOT NULL,
 firm TEXT NOT NULL,
 words TEXT NOT NULL,
 location TEXT NOT NULL,
 wbs_code TEXT,
 clause_id TEXT REFERENCES hse_contract_clauses(id),
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
 file_id TEXT REFERENCES core_files(id),
 state TEXT NOT NULL DEFAULT 'RECEIVED' CHECK(state IN ('RECEIVED','REPLIED','ACCEPTED','WAIVED','DEDUCTED')),
 finding_id TEXT REFERENCES hse_client_findings(id),
 subcontractor_id TEXT REFERENCES ctr_subcontractors(id),
 back_state TEXT NOT NULL DEFAULT 'OPEN' CHECK(back_state IN ('OPEN','WAITING','RECOVERED','OURS')),
 back_paise INTEGER CHECK(back_paise>=0 AND back_paise<=amount_paise),
 back_reason TEXT,
 observation_id TEXT REFERENCES hse_observations(id),
 sent_back TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- A check line that a project or the company switches off or adds, through its approval.
-- line_json holds the new line. A permit keeps the lines that it started with.
CREATE TABLE IF NOT EXISTS hse_checklist_changes (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 type_code TEXT NOT NULL,
 action TEXT NOT NULL DEFAULT 'OFF' CHECK(action IN ('OFF','ON','ADD')),
 line_key TEXT NOT NULL,
 line_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(line_json)),
 reason TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK(state IN ('SUBMITTED','APPROVED','REFUSED','REPLACED')),
 sent_back TEXT,
 approved_at TEXT,
 approved_by TEXT REFERENCES iam_users(id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- An emergency drill: who came against who was on site, and how fast.
CREATE TABLE IF NOT EXISTS hse_drills (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 kind TEXT NOT NULL CHECK(kind IN ('FIRE','FALL_RESCUE','COLLAPSE','MEDICAL','CONFINED_SPACE')),
 held_at TEXT NOT NULL,
 on_site INTEGER NOT NULL CHECK(on_site>0),
 mustered INTEGER NOT NULL CHECK(mustered>=0 AND mustered<=on_site),
 response_seconds INTEGER NOT NULL CHECK(response_seconds>0),
 findings TEXT,
 photo_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(photo_ids_json)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The older observations have no kind and no state: they are the records of Subcontracts.
ALTER TABLE hse_observations ADD COLUMN kind TEXT CHECK(kind IN ('UNSAFE_ACT','UNSAFE_CONDITION','POSITIVE'));
ALTER TABLE hse_observations ADD COLUMN state TEXT CHECK(state IN ('OPEN','ACTION_DONE','CLOSED'));
ALTER TABLE hse_observations ADD COLUMN seen_at TEXT;
ALTER TABLE hse_observations ADD COLUMN due_at TEXT;
ALTER TABLE hse_observations ADD COLUMN wbs_code TEXT;
ALTER TABLE hse_observations ADD COLUMN subcontractor_id TEXT REFERENCES ctr_subcontractors(id);
ALTER TABLE hse_observations ADD COLUMN work_order_id TEXT REFERENCES ctr_work_orders(id);
ALTER TABLE hse_observations ADD COLUMN permit_id TEXT REFERENCES hse_permits(id);
ALTER TABLE hse_observations ADD COLUMN client_inspection_id TEXT REFERENCES hse_client_inspections(id);
ALTER TABLE hse_observations ADD COLUMN rule_code TEXT;
ALTER TABLE hse_observations ADD COLUMN instance_no INTEGER CHECK(instance_no>0);
ALTER TABLE hse_observations ADD COLUMN persons_count INTEGER CHECK(persons_count>0);
ALTER TABLE hse_observations ADD COLUMN worker_ids_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE hse_observations ADD COLUMN penalty_state TEXT CHECK(penalty_state IN ('PROPOSED','APPROVED','SENT_BACK'));
ALTER TABLE hse_observations ADD COLUMN proposed_paise INTEGER CHECK(proposed_paise>=0);
ALTER TABLE hse_observations ADD COLUMN penalty_working_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE hse_observations ADD COLUMN penalty_sent_back TEXT;
ALTER TABLE hse_observations ADD COLUMN debit_note_id TEXT REFERENCES ctr_debit_notes(id);
ALTER TABLE hse_observations ADD COLUMN action_words TEXT;
ALTER TABLE hse_observations ADD COLUMN action_at TEXT;
ALTER TABLE hse_observations ADD COLUMN action_by TEXT REFERENCES iam_users(id);
ALTER TABLE hse_observations ADD COLUMN action_photo_ids_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE hse_observations ADD COLUMN verify_note TEXT;
ALTER TABLE hse_observations ADD COLUMN closed_at TEXT;
ALTER TABLE hse_observations ADD COLUMN closed_by TEXT REFERENCES iam_users(id);
ALTER TABLE hse_observations ADD COLUMN geo_distance_m INTEGER CHECK(geo_distance_m>=0);
ALTER TABLE hse_observations ADD COLUMN entered_offline INTEGER NOT NULL DEFAULT 0 CHECK(entered_offline IN (0,1));
ALTER TABLE hse_observations ADD COLUMN made_at TEXT;
CREATE INDEX IF NOT EXISTS hse_options_scope_idx ON hse_options(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_options_project_id_idx ON hse_options(project_id);
CREATE INDEX IF NOT EXISTS hse_permit_types_scope_idx ON hse_permit_types(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_permit_types_project_id_idx ON hse_permit_types(project_id);
CREATE INDEX IF NOT EXISTS hse_plans_scope_idx ON hse_plans(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_plans_project_id_idx ON hse_plans(project_id);
CREATE INDEX IF NOT EXISTS hse_plans_file_id_idx ON hse_plans(file_id);
CREATE INDEX IF NOT EXISTS hse_plans_approved_by_idx ON hse_plans(approved_by);
CREATE INDEX IF NOT EXISTS hse_hira_scope_idx ON hse_hira(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_hira_project_id_idx ON hse_hira(project_id);
CREATE INDEX IF NOT EXISTS hse_hira_activity_id_idx ON hse_hira(activity_id);
CREATE INDEX IF NOT EXISTS hse_hira_approved_by_idx ON hse_hira(approved_by);
CREATE INDEX IF NOT EXISTS hse_jsa_scope_idx ON hse_jsa(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_jsa_project_id_idx ON hse_jsa(project_id);
CREATE INDEX IF NOT EXISTS hse_jsa_hira_id_idx ON hse_jsa(hira_id);
CREATE INDEX IF NOT EXISTS hse_jsa_activity_id_idx ON hse_jsa(activity_id);
CREATE INDEX IF NOT EXISTS hse_jsa_work_item_id_idx ON hse_jsa(work_item_id);
CREATE INDEX IF NOT EXISTS hse_jsa_approved_by_idx ON hse_jsa(approved_by);
CREATE INDEX IF NOT EXISTS hse_workers_scope_idx ON hse_workers(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_workers_project_id_idx ON hse_workers(project_id);
CREATE INDEX IF NOT EXISTS hse_workers_subcontractor_id_idx ON hse_workers(subcontractor_id);
CREATE INDEX IF NOT EXISTS hse_inductions_scope_idx ON hse_inductions(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_inductions_project_id_idx ON hse_inductions(project_id);
CREATE INDEX IF NOT EXISTS hse_inductions_worker_id_idx ON hse_inductions(worker_id);
CREATE INDEX IF NOT EXISTS hse_inductions_file_id_idx ON hse_inductions(file_id);
CREATE INDEX IF NOT EXISTS hse_medical_records_scope_idx ON hse_medical_records(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_medical_records_project_id_idx ON hse_medical_records(project_id);
CREATE INDEX IF NOT EXISTS hse_medical_records_worker_id_idx ON hse_medical_records(worker_id);
CREATE INDEX IF NOT EXISTS hse_medical_records_file_id_idx ON hse_medical_records(file_id);
CREATE INDEX IF NOT EXISTS hse_worker_certs_scope_idx ON hse_worker_certs(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_worker_certs_project_id_idx ON hse_worker_certs(project_id);
CREATE INDEX IF NOT EXISTS hse_worker_certs_worker_id_idx ON hse_worker_certs(worker_id);
CREATE INDEX IF NOT EXISTS hse_worker_certs_file_id_idx ON hse_worker_certs(file_id);
CREATE INDEX IF NOT EXISTS hse_toolbox_talks_scope_idx ON hse_toolbox_talks(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_toolbox_talks_project_id_idx ON hse_toolbox_talks(project_id);
CREATE INDEX IF NOT EXISTS hse_toolbox_talks_subcontractor_id_idx ON hse_toolbox_talks(subcontractor_id);
CREATE INDEX IF NOT EXISTS hse_incidents_scope_idx ON hse_incidents(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_incidents_project_id_idx ON hse_incidents(project_id);
CREATE INDEX IF NOT EXISTS hse_incidents_subcontractor_id_idx ON hse_incidents(subcontractor_id);
CREATE INDEX IF NOT EXISTS hse_incidents_work_order_id_idx ON hse_incidents(work_order_id);
CREATE INDEX IF NOT EXISTS hse_incidents_permit_id_idx ON hse_incidents(permit_id);
CREATE INDEX IF NOT EXISTS hse_incidents_investigator_id_idx ON hse_incidents(investigator_id);
CREATE INDEX IF NOT EXISTS hse_incident_actions_scope_idx ON hse_incident_actions(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_incident_actions_project_id_idx ON hse_incident_actions(project_id);
CREATE INDEX IF NOT EXISTS hse_incident_actions_incident_id_idx ON hse_incident_actions(incident_id);
CREATE INDEX IF NOT EXISTS hse_incident_actions_owner_id_idx ON hse_incident_actions(owner_id);
CREATE INDEX IF NOT EXISTS hse_permits_scope_idx ON hse_permits(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_permits_project_id_idx ON hse_permits(project_id);
CREATE INDEX IF NOT EXISTS hse_permits_type_id_idx ON hse_permits(type_id);
CREATE INDEX IF NOT EXISTS hse_permits_activity_id_idx ON hse_permits(activity_id);
CREATE INDEX IF NOT EXISTS hse_permits_budget_line_id_idx ON hse_permits(budget_line_id);
CREATE INDEX IF NOT EXISTS hse_permits_work_item_id_idx ON hse_permits(work_item_id);
CREATE INDEX IF NOT EXISTS hse_permits_subcontractor_id_idx ON hse_permits(subcontractor_id);
CREATE INDEX IF NOT EXISTS hse_permits_work_order_id_idx ON hse_permits(work_order_id);
CREATE INDEX IF NOT EXISTS hse_permits_jsa_id_idx ON hse_permits(jsa_id);
CREATE INDEX IF NOT EXISTS hse_permits_supervisor_id_idx ON hse_permits(supervisor_id);
CREATE INDEX IF NOT EXISTS hse_permits_issuer_id_idx ON hse_permits(issuer_id);
CREATE INDEX IF NOT EXISTS hse_permits_issued_by_idx ON hse_permits(issued_by);
CREATE INDEX IF NOT EXISTS hse_permits_authorised_by_idx ON hse_permits(authorised_by);
CREATE INDEX IF NOT EXISTS hse_permits_suspended_by_idx ON hse_permits(suspended_by);
CREATE INDEX IF NOT EXISTS hse_permits_incident_id_idx ON hse_permits(incident_id);
CREATE INDEX IF NOT EXISTS hse_permits_handed_back_by_idx ON hse_permits(handed_back_by);
CREATE INDEX IF NOT EXISTS hse_permits_closed_by_idx ON hse_permits(closed_by);
CREATE INDEX IF NOT EXISTS hse_permit_workers_scope_idx ON hse_permit_workers(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_permit_workers_project_id_idx ON hse_permit_workers(project_id);
CREATE INDEX IF NOT EXISTS hse_permit_workers_worker_id_idx ON hse_permit_workers(worker_id);
CREATE INDEX IF NOT EXISTS hse_permit_extensions_scope_idx ON hse_permit_extensions(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_permit_extensions_project_id_idx ON hse_permit_extensions(project_id);
CREATE INDEX IF NOT EXISTS hse_gate_log_scope_idx ON hse_gate_log(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_gate_log_project_id_idx ON hse_gate_log(project_id);
CREATE INDEX IF NOT EXISTS hse_gate_log_permit_id_idx ON hse_gate_log(permit_id);
CREATE INDEX IF NOT EXISTS hse_gate_log_work_item_id_idx ON hse_gate_log(work_item_id);
CREATE INDEX IF NOT EXISTS hse_gate_log_worker_id_idx ON hse_gate_log(worker_id);
CREATE INDEX IF NOT EXISTS hse_scaffolds_scope_idx ON hse_scaffolds(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_scaffolds_project_id_idx ON hse_scaffolds(project_id);
CREATE INDEX IF NOT EXISTS hse_equipment_scope_idx ON hse_equipment(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_equipment_project_id_idx ON hse_equipment(project_id);
CREATE INDEX IF NOT EXISTS hse_equipment_subcontractor_id_idx ON hse_equipment(subcontractor_id);
CREATE INDEX IF NOT EXISTS hse_inspections_scope_idx ON hse_inspections(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_inspections_project_id_idx ON hse_inspections(project_id);
CREATE INDEX IF NOT EXISTS hse_inspections_scaffold_id_idx ON hse_inspections(scaffold_id);
CREATE INDEX IF NOT EXISTS hse_inspections_equipment_id_idx ON hse_inspections(equipment_id);
CREATE INDEX IF NOT EXISTS hse_penalty_rules_scope_idx ON hse_penalty_rules(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_penalty_rules_project_id_idx ON hse_penalty_rules(project_id);
CREATE INDEX IF NOT EXISTS hse_client_inspections_scope_idx ON hse_client_inspections(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_client_inspections_project_id_idx ON hse_client_inspections(project_id);
CREATE INDEX IF NOT EXISTS hse_client_inspections_file_id_idx ON hse_client_inspections(file_id);
CREATE INDEX IF NOT EXISTS hse_client_findings_scope_idx ON hse_client_findings(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_client_findings_project_id_idx ON hse_client_findings(project_id);
CREATE INDEX IF NOT EXISTS hse_client_findings_replied_by_idx ON hse_client_findings(replied_by);
CREATE INDEX IF NOT EXISTS hse_client_findings_closed_by_idx ON hse_client_findings(closed_by);
CREATE INDEX IF NOT EXISTS hse_contract_clauses_scope_idx ON hse_contract_clauses(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_contract_clauses_project_id_idx ON hse_contract_clauses(project_id);
CREATE INDEX IF NOT EXISTS hse_contract_clauses_file_id_idx ON hse_contract_clauses(file_id);
CREATE INDEX IF NOT EXISTS hse_client_penalties_scope_idx ON hse_client_penalties(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_client_penalties_project_id_idx ON hse_client_penalties(project_id);
CREATE INDEX IF NOT EXISTS hse_client_penalties_clause_id_idx ON hse_client_penalties(clause_id);
CREATE INDEX IF NOT EXISTS hse_client_penalties_file_id_idx ON hse_client_penalties(file_id);
CREATE INDEX IF NOT EXISTS hse_client_penalties_finding_id_idx ON hse_client_penalties(finding_id);
CREATE INDEX IF NOT EXISTS hse_client_penalties_subcontractor_id_idx ON hse_client_penalties(subcontractor_id);
CREATE INDEX IF NOT EXISTS hse_client_penalties_observation_id_idx ON hse_client_penalties(observation_id);
CREATE INDEX IF NOT EXISTS hse_checklist_changes_scope_idx ON hse_checklist_changes(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_checklist_changes_project_id_idx ON hse_checklist_changes(project_id);
CREATE INDEX IF NOT EXISTS hse_checklist_changes_approved_by_idx ON hse_checklist_changes(approved_by);
CREATE INDEX IF NOT EXISTS hse_drills_scope_idx ON hse_drills(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_drills_project_id_idx ON hse_drills(project_id);
CREATE INDEX IF NOT EXISTS hse_observations_subcontractor_id_idx ON hse_observations(subcontractor_id);
CREATE INDEX IF NOT EXISTS hse_observations_work_order_id_idx ON hse_observations(work_order_id);
CREATE INDEX IF NOT EXISTS hse_observations_permit_id_idx ON hse_observations(permit_id);
CREATE INDEX IF NOT EXISTS hse_observations_client_inspection_id_idx ON hse_observations(client_inspection_id);
CREATE INDEX IF NOT EXISTS hse_observations_debit_note_id_idx ON hse_observations(debit_note_id);
CREATE INDEX IF NOT EXISTS hse_observations_action_by_idx ON hse_observations(action_by);
CREATE INDEX IF NOT EXISTS hse_observations_closed_by_idx ON hse_observations(closed_by);
CREATE INDEX IF NOT EXISTS hse_permits_place_idx ON hse_permits(project_id,location_key,state,valid_to);
CREATE INDEX IF NOT EXISTS hse_observations_due_idx ON hse_observations(project_id,state,due_at);
CREATE INDEX IF NOT EXISTS hse_gate_log_day_idx ON hse_gate_log(project_id,day);
-- One value for each level. One rule in force for each level. One open extension of a permit.
CREATE UNIQUE INDEX IF NOT EXISTS hse_options_key_key ON hse_options(company_id,key,coalesce(project_id,'')) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS hse_penalty_rules_key ON hse_penalty_rules(company_id,coalesce(project_id,''),code) WHERE state='ACTIVE' AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS hse_permit_extensions_open_key ON hse_permit_extensions(permit_id) WHERE state='REQUESTED' AND deleted_at IS NULL;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.hse.p2101:default:*','ff.hse.p2101','default','*',0,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2101:environment:development','ff.hse.p2101','environment','development',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2101:environment:test','ff.hse.p2101','environment','test',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2102:default:*','ff.hse.p2102','default','*',0,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2102:environment:development','ff.hse.p2102','environment','development',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2102:environment:test','ff.hse.p2102','environment','test',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2103:default:*','ff.hse.p2103','default','*',0,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2103:environment:development','ff.hse.p2103','environment','development',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2103:environment:test','ff.hse.p2103','environment','test',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2104:default:*','ff.hse.p2104','default','*',0,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2104:environment:development','ff.hse.p2104','environment','development',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2104:environment:test','ff.hse.p2104','environment','test',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2105:default:*','ff.hse.p2105','default','*',0,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2105:environment:development','ff.hse.p2105','environment','development',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2105:environment:test','ff.hse.p2105','environment','test',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2106:default:*','ff.hse.p2106','default','*',0,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2106:environment:development','ff.hse.p2106','environment','development',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2106:environment:test','ff.hse.p2106','environment','test',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2107:default:*','ff.hse.p2107','default','*',0,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2107:environment:development','ff.hse.p2107','environment','development',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2107:environment:test','ff.hse.p2107','environment','test',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2108:default:*','ff.hse.p2108','default','*',0,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2108:environment:development','ff.hse.p2108','environment','development',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2108:environment:test','ff.hse.p2108','environment','test',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2109:default:*','ff.hse.p2109','default','*',0,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2109:environment:development','ff.hse.p2109','environment','development',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2109:environment:test','ff.hse.p2109','environment','test',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2110:default:*','ff.hse.p2110','default','*',0,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2110:environment:development','ff.hse.p2110','environment','development',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2110:environment:test','ff.hse.p2110','environment','test',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2111:default:*','ff.hse.p2111','default','*',0,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2111:environment:development','ff.hse.p2111','environment','development',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2111:environment:test','ff.hse.p2111','environment','test',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2112:default:*','ff.hse.p2112','default','*',0,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2112:environment:development','ff.hse.p2112','environment','development',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2112:environment:test','ff.hse.p2112','environment','test',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2113:default:*','ff.hse.p2113','default','*',0,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2113:environment:development','ff.hse.p2113','environment','development',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2113:environment:test','ff.hse.p2113','environment','test',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2114:default:*','ff.hse.p2114','default','*',0,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2114:environment:development','ff.hse.p2114','environment','development',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2114:environment:test','ff.hse.p2114','environment','test',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2115:default:*','ff.hse.p2115','default','*',0,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2115:environment:development','ff.hse.p2115','environment','development',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration'),
('ff.hse.p2115:environment:test','ff.hse.p2115','environment','test',1,'20270101111500_hse_foundation','2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
-- Who decides which paper, provisional until ERP-127. The maker never decides the own
-- paper.
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('HSE_PLAN:1','HSE_PLAN',1,'[{"code": "HSEMGR", "role": "HSEMGR", "label": "Safety Manager"}, {"code": "PM", "role": "PM", "label": "Project Manager"}]',1,'2026-12-31','migration','2026-12-31','migration'),
('HSE_HIRA:1','HSE_HIRA',1,'[{"code": "HSEMGR", "role": "HSEMGR", "label": "Safety Manager"}, {"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "extreme", "equals": true}, "reason": "The risk that stays is not extreme"}]',1,'2026-12-31','migration','2026-12-31','migration'),
('HSE_JSA:1','HSE_JSA',1,'[{"code": "HSEE", "role": "HSEE", "label": "Safety Engineer"}, {"code": "HSEMGR", "role": "HSEMGR", "label": "Safety Manager", "when": {"field": "highRisk", "equals": true}, "reason": "No permit of high risk"}]',1,'2026-12-31','migration','2026-12-31','migration'),
('HSE_PERMIT:1','HSE_PERMIT',1,'[{"code": "HSEE", "role": "HSEE", "label": "Safety Engineer issues"}, {"code": "CM", "role": "CM", "label": "Construction Manager authorises", "when": {"field": "highRisk", "equals": true}, "reason": "Not a permit of high risk"}]',1,'2026-12-31','migration','2026-12-31','migration'),
('HSE_PERMIT_EXTENSION:1','HSE_PERMIT_EXTENSION',1,'[{"code": "HSEE", "role": "HSEE", "label": "Safety Engineer issues"}, {"code": "CM", "role": "CM", "label": "Construction Manager authorises", "when": {"field": "highRisk", "equals": true}, "reason": "Not a permit of high risk"}]',1,'2026-12-31','migration','2026-12-31','migration'),
('HSE_PENALTY:1','HSE_PENALTY',1,'[{"code": "HSEMGR", "role": "HSEMGR", "label": "Safety Manager"}, {"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "amount", "min": 10000000}, "reason": "Below ₹1 lakh"}]',1,'2026-12-31','migration','2026-12-31','migration'),
('HSE_CLIENT_PENALTY:1','HSE_CLIENT_PENALTY',1,'[{"code": "PM", "role": "PM", "label": "Project Manager"}]',1,'2026-12-31','migration','2026-12-31','migration'),
('HSE_INCIDENT_CLOSURE:1','HSE_INCIDENT_CLOSURE',1,'[{"code": "HSEMGR", "role": "HSEMGR", "label": "Safety Manager"}, {"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "serious", "equals": true}, "reason": "No lost-time injury or fatality"}]',1,'2026-12-31','migration','2026-12-31','migration'),
('HSE_CHECKLIST_CHANGE:1','HSE_CHECKLIST_CHANGE',1,'[{"code": "HSEMGR", "role": "HSEMGR", "label": "Safety Manager"}]',1,'2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_signoff_chains(id,report_key,generated_by_role,approved_by_role,authorised_by_role,created_at,created_by,updated_at,updated_by) VALUES ('default-safety','safety','HSEE','HSEMGR','PM','2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
-- The menu, in the order of the work. A page that a later prompt builds shows only when
-- it is there (src/shared/hsePages.js). The older safety page becomes Safety KPIs.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/hse/home','Safety',8,'Safety dashboard','hse.home.view','site','ff.hse.p2102',1,11,'2026-12-31','2026-12-31','migration','migration'),
('/hse/portal','Safety',8,'Safety portal','hse.portal.view','site','ff.hse.p2110',1,12,'2026-12-31','2026-12-31','migration','migration'),
('/hse/permits','Safety',8,'Permits to work','hse.permit.view','site','ff.hse.p2104',1,13,'2026-12-31','2026-12-31','migration','migration'),
('/hse/workers','Safety',8,'Workers and training','hse.worker.view','site','ff.hse.p2105',1,14,'2026-12-31','2026-12-31','migration','migration'),
('/hse/ppe-register','Safety',8,'PPE','hse.worker.view','site','ff.hse.p2106',1,15,'2026-12-31','2026-12-31','migration','migration'),
('/hse/observations','Safety',8,'Inspections and observations','hse.observation.view','site','ff.hse.p2107',1,16,'2026-12-31','2026-12-31','migration','migration'),
('/hse/penalties','Safety',8,'Violations and penalties','hse.penalty.view','site','ff.hse.p2108',1,17,'2026-12-31','2026-12-31','migration','migration'),
('/hse/incidents','Safety',8,'Incidents','hse.incident.view','site','ff.hse.p2109',1,18,'2026-12-31','2026-12-31','migration','migration'),
('/hse/client-inspections','Safety',8,'Contract and client inspections','hse.contract.view','site','ff.hse.p2110',1,19,'2026-12-31','2026-12-31','migration','migration'),
('/hse/welfare','Safety',8,'Welfare and drills','hse.inspection.view','site','ff.hse.p2111',1,20,'2026-12-31','2026-12-31','migration','migration'),
('/hse/rounds','Safety',8,'Safety rounds and display','hse.inspection.view','site','ff.hse.p2112',1,21,'2026-12-31','2026-12-31','migration','migration'),
('/hse/safety-score','Safety',8,'Subcontractor safety score','hse.penalty.view','site','ff.hse.p2112',1,22,'2026-12-31','2026-12-31','migration','migration'),
('/hse/approvals','Safety',8,'Safety approvals','hse.portal.view','site','ff.hse.p2113',1,23,'2026-12-31','2026-12-31','migration','migration'),
('/hse/reports','Safety',8,'Safety reports','hse.report.view','site','ff.hse.p2114',1,24,'2026-12-31','2026-12-31','migration','migration'),
('/hse/settings','Safety',8,'Safety options','hse.settings.edit','site','ff.hse.p2101',1,25,'2026-12-31','2026-12-31','migration','migration') ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET group_name='More safety pages',label='Safety KPIs',position=60,updated_at='2026-12-31',updated_by='migration' WHERE id='/safety';
