-- ERP-117: the safety plan, the HIRA of each kind of work and the JSA tied to the plan, the
-- work desk and the method statement, so that a permit is known days before the work.
-- One HIRA covers every activity of its kind: slab 14, slab 15 and so on. activity_id keeps
-- the first one.
ALTER TABLE hse_hira ADD COLUMN activities_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(activities_json));
UPDATE hse_hira SET activities_json='["'||activity_id||'"]' WHERE activity_id IS NOT NULL;
-- The steps that were read to the crew, by their place in steps_json.
ALTER TABLE hse_jsa ADD COLUMN method_statement_id TEXT REFERENCES qa_method_statements(id);
ALTER TABLE hse_jsa ADD COLUMN briefed_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(briefed_json));
CREATE INDEX IF NOT EXISTS hse_jsa_method_statement_id_idx ON hse_jsa(method_statement_id);
-- The crew of a JSA, and how each worker said that the steps were explained.
CREATE TABLE IF NOT EXISTS hse_jsa_crew (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 jsa_id TEXT NOT NULL REFERENCES hse_jsa(id),
 worker_id TEXT NOT NULL REFERENCES hse_workers(id),
 briefed_at TEXT,
 how TEXT CHECK(how IN ('CARD','SIGN')),
 signature_file_id TEXT REFERENCES core_files(id),
 CHECK((briefed_at IS NULL)=(how IS NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS hse_jsa_crew_scope_idx ON hse_jsa_crew(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_jsa_crew_project_id_idx ON hse_jsa_crew(project_id);
CREATE INDEX IF NOT EXISTS hse_jsa_crew_worker_id_idx ON hse_jsa_crew(worker_id);
CREATE INDEX IF NOT EXISTS hse_jsa_crew_signature_file_id_idx ON hse_jsa_crew(signature_file_id);
CREATE UNIQUE INDEX IF NOT EXISTS hse_jsa_crew_key ON hse_jsa_crew(jsa_id,worker_id) WHERE deleted_at IS NULL;
-- From which height or depth a permit of this type is needed, in thousandths of a metre.
-- Empty: any height or depth that is entered needs it.
ALTER TABLE hse_permit_types ADD COLUMN from_milli INTEGER CHECK(from_milli>=0);
-- What of the work makes it dangerous: how high, how deep, and its machines.
ALTER TABLE site_work_items ADD COLUMN height_milli INTEGER CHECK(height_milli>=0);
ALTER TABLE site_work_items ADD COLUMN depth_milli INTEGER CHECK(depth_milli>=0);
ALTER TABLE site_work_items ADD COLUMN machine_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(machine_ids_json));
-- The safety aspects of a method statement: the hazards of its HIRA, PPE, permits, emergency
-- and the responsible persons. The Safety Engineer checks them before the Quality Manager.
ALTER TABLE qa_method_statements ADD COLUMN safety_json TEXT CHECK(safety_json IS NULL OR json_valid(safety_json));
-- A clause of the contract that the ERP keeps by itself.
ALTER TABLE hse_contract_clauses ADD COLUMN rule TEXT CHECK(rule IN ('METHOD_SAFETY'));
UPDATE wf_definitions SET active=0 WHERE id='QA_METHOD_STATEMENT:1';
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('QA_METHOD_STATEMENT:2','QA_METHOD_STATEMENT',2,'[{"code": "HSEE", "role": "HSEE", "label": "Safety Engineer check", "when": {"field": "safety", "equals": true}, "reason": "No safety aspects"}, {"code": "QCMGR", "role": "QCMGR", "label": "Quality Manager", "when": {"field": "byManager", "equals": false}, "reason": "The Quality Manager wrote it"}, {"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "byManager", "equals": true}, "reason": "The Quality Manager decides"}]',1,'2027-01-05','migration','2027-01-05','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/hse/plans','Safety',8,'Safety plan','hse.plan.view','site','ff.hse.p2103',1,12.2,'2027-01-05','2027-01-05','migration','migration'),
('/hse/hira','Safety',8,'Hazards and risks (HIRA)','hse.plan.view','site','ff.hse.p2103',1,12.4,'2027-01-05','2027-01-05','migration','migration'),
('/hse/jsa','Safety',8,'Job safety analysis (JSA)','hse.plan.view','site','ff.hse.p2103',1,12.6,'2027-01-05','2027-01-05','migration','migration'),
('/hse/permit-needs','Safety',8,'Permits needed','hse.plan.view','site','ff.hse.p2103',1,12.8,'2027-01-05','2027-01-05','migration','migration') ON CONFLICT DO NOTHING;
