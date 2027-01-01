-- Violations and penalties (ERP-122): the schedule of a work order, changes of the schedule
-- through their approval, the written warning, the removal list, a safety arrangement at the
-- cost of the party, and what a penalty of the client relates to.
-- A rule of a work order goes before the one of its project, and that before the company's.
ALTER TABLE hse_penalty_rules ADD COLUMN work_order_id TEXT REFERENCES ctr_work_orders(id);
ALTER TABLE hse_penalty_rules ADD COLUMN words_te TEXT;
ALTER TABLE hse_penalty_rules ADD COLUMN severity TEXT NOT NULL DEFAULT 'MEDIUM' CHECK(severity IN ('LOW','MEDIUM','HIGH','CRITICAL'));
ALTER TABLE hse_penalty_rules ADD COLUMN removes INTEGER NOT NULL DEFAULT 0 CHECK(removes IN (0,1));
CREATE INDEX IF NOT EXISTS hse_penalty_rules_work_order_id_idx ON hse_penalty_rules(work_order_id);
CREATE INDEX IF NOT EXISTS hse_penalty_rules_code_idx ON hse_penalty_rules(company_id,code,state);
-- project_id is the project whose Project Director decides, also for a rule of every project.
-- rules_json: [{ code, words, te, unit, severity, warns, removes, firstPaise, secondPaise,
-- thirdPaise, demoRate, end }]. end: the rule is not used any more.
CREATE TABLE IF NOT EXISTS hse_penalty_rule_changes (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 scope TEXT NOT NULL CHECK(scope IN ('COMPANY','PROJECT','WORK_ORDER')),
 work_order_id TEXT REFERENCES ctr_work_orders(id),
 rules_json TEXT NOT NULL CHECK(json_valid(rules_json)),
 reason TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK(state IN ('SUBMITTED','APPROVED','REFUSED')),
 sent_back TEXT,
 approved_at TEXT,
 approved_by TEXT REFERENCES iam_users(id),
 CHECK((scope='WORK_ORDER')=(work_order_id IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS hse_penalty_rule_changes_scope_idx ON hse_penalty_rule_changes(company_id,project_id,state);
CREATE INDEX IF NOT EXISTS hse_penalty_rule_changes_project_id_idx ON hse_penalty_rule_changes(project_id);
CREATE INDEX IF NOT EXISTS hse_penalty_rule_changes_work_order_id_idx ON hse_penalty_rule_changes(work_order_id);
CREATE INDEX IF NOT EXISTS hse_penalty_rule_changes_approved_by_idx ON hse_penalty_rule_changes(approved_by);
-- The written warning of a violation. It has no amount.
CREATE TABLE IF NOT EXISTS hse_warning_letters (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 observation_id TEXT NOT NULL UNIQUE REFERENCES hse_observations(id),
 subcontractor_id TEXT NOT NULL REFERENCES ctr_subcontractors(id),
 rule_code TEXT NOT NULL,
 rule_words TEXT NOT NULL,
 instance_no INTEGER NOT NULL CHECK(instance_no>0),
 next_paise INTEGER CHECK(next_paise>=0),
 next_demo INTEGER NOT NULL DEFAULT 0 CHECK(next_demo IN (0,1)),
 day TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS hse_warning_letters_scope_idx ON hse_warning_letters(company_id,project_id,day);
CREATE INDEX IF NOT EXISTS hse_warning_letters_project_id_idx ON hse_warning_letters(project_id);
CREATE INDEX IF NOT EXISTS hse_warning_letters_subcontractor_id_idx ON hse_warning_letters(subcontractor_id);
-- A worker who breaks the same rule for the third time. Approved: the gate refuses the
-- worker on this project. Lifted by the Safety Manager after a new induction.
CREATE TABLE IF NOT EXISTS hse_worker_removals (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 worker_id TEXT NOT NULL REFERENCES hse_workers(id),
 observation_id TEXT NOT NULL REFERENCES hse_observations(id),
 rule_code TEXT NOT NULL,
 instance_no INTEGER NOT NULL CHECK(instance_no>0),
 state TEXT NOT NULL DEFAULT 'WAITING' CHECK(state IN ('WAITING','APPROVED','KEPT','LIFTED')),
 sent_back TEXT,
 approved_at TEXT,
 approved_by TEXT REFERENCES iam_users(id),
 lifted_at TEXT,
 lifted_by TEXT REFERENCES iam_users(id),
 UNIQUE(observation_id,worker_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS hse_worker_removals_scope_idx ON hse_worker_removals(company_id,project_id,state);
CREATE INDEX IF NOT EXISTS hse_worker_removals_project_id_idx ON hse_worker_removals(project_id);
CREATE INDEX IF NOT EXISTS hse_worker_removals_worker_id_idx ON hse_worker_removals(worker_id,state);
CREATE INDEX IF NOT EXISTS hse_worker_removals_approved_by_idx ON hse_worker_removals(approved_by);
CREATE INDEX IF NOT EXISTS hse_worker_removals_lifted_by_idx ON hse_worker_removals(lifted_by);
-- What we had to do ourselves because the party did not act in time. lines_json:
-- [{ kind, sourceId, words, quantityMilli, unit, amountPaise, paper }] from the labour
-- record of a day (LABOUR), an issue slip (MATERIAL) or the paper of a vendor (VENDOR).
CREATE TABLE IF NOT EXISTS hse_arrangements (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 observation_id TEXT NOT NULL UNIQUE REFERENCES hse_observations(id),
 words TEXT NOT NULL,
 lines_json TEXT NOT NULL CHECK(json_valid(lines_json)),
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
 state TEXT NOT NULL DEFAULT 'WAITING' CHECK(state IN ('WAITING','APPROVED','SENT_BACK')),
 sent_back TEXT,
 record_id TEXT REFERENCES hse_observations(id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS hse_arrangements_scope_idx ON hse_arrangements(company_id,project_id,state);
CREATE INDEX IF NOT EXISTS hse_arrangements_project_id_idx ON hse_arrangements(project_id);
CREATE INDEX IF NOT EXISTS hse_arrangements_record_id_idx ON hse_arrangements(record_id);
-- A record that only carries a recovery names the record it comes from: the penalty of the
-- client or the violation. Its papers are the proof of the debit note too.
ALTER TABLE hse_observations ADD COLUMN origin_id TEXT;
CREATE INDEX IF NOT EXISTS hse_observations_origin_idx ON hse_observations(origin_id);
ALTER TABLE hse_client_penalties ADD COLUMN source_observation_id TEXT REFERENCES hse_observations(id);
ALTER TABLE hse_client_penalties ADD COLUMN work_order_id TEXT REFERENCES ctr_work_orders(id);
ALTER TABLE hse_client_penalties ADD COLUMN our_bill_no TEXT;
ALTER TABLE hse_client_penalties ADD COLUMN our_bill_on TEXT;
CREATE INDEX IF NOT EXISTS hse_client_penalties_work_order_id_idx ON hse_client_penalties(work_order_id);
CREATE INDEX IF NOT EXISTS hse_client_penalties_source_observation_id_idx ON hse_client_penalties(source_observation_id);
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('HSE_PENALTY_RULES:1','HSE_PENALTY_RULES',1,'[{"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "companyWide", "equals": false}, "reason": "For every project"}, {"code": "PD", "role": "PD", "label": "Project Director"}]',1,'2027-01-04','migration','2027-01-04','migration'),
('HSE_WORKER_REMOVAL:1','HSE_WORKER_REMOVAL',1,'[{"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "makerIsPm", "equals": false}, "reason": "The Project Manager made the record"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "makerIsPm", "equals": true}, "reason": "Not needed"}]',1,'2027-01-04','migration','2027-01-04','migration'),
('HSE_ARRANGEMENT:1','HSE_ARRANGEMENT',1,'[{"code": "PM", "role": "PM", "label": "Project Manager"}]',1,'2027-01-04','migration','2027-01-04','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/hse/penalty-schedule','Safety',8,'Penalty schedule','hse.penalty.view','site','ff.hse.p2108',1,17.2,'2027-01-04','2027-01-04','migration','migration'),
('/hse/client-penalties','Safety',8,'Client penalties','hse.penalty.view','site','ff.hse.p2108',1,17.4,'2027-01-04','2027-01-04','migration','migration') ON CONFLICT DO NOTHING;
INSERT INTO qa_formats(id,module,format_no,title,revision,revised_on,orientation,copy_marks,reason,state,created_at,created_by,updated_at,updated_by) VALUES
('CLS/HSE/F-07:0','HSE','CLS/HSE/F-07','Written safety warning',0,'2027-01-04','portrait','[]','First layout','ACTIVE','2027-01-04','migration','2027-01-04','migration') ON CONFLICT DO NOTHING;
