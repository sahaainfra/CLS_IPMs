-- Safety inspections (ERP-121): the inspection types with their check lines and how often
-- they are made, the version of the lines that an inspection used, changes of a company
-- standard, and where an observation came from.
-- project_id is empty for a type of every project. lines_json: [{ key, text, te, kind, photo,
-- unit, least, most, stop, locked, shows }], limits in thousandths. The lines stay as they
-- were made; every later change is a row of hse_checklist_changes.
CREATE TABLE IF NOT EXISTS hse_inspection_schedules (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL,
 title TEXT NOT NULL,
 every TEXT NOT NULL DEFAULT 'DAY' CHECK(every IN ('DAY','WEEK','MONTH')),
 subject TEXT NOT NULL DEFAULT 'SITE' CHECK(subject IN ('SITE','SCAFFOLD','EXTINGUISHER','EQUIPMENT','MACHINE')),
 lines_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(lines_json)),
 in_use INTEGER NOT NULL DEFAULT 1 CHECK(in_use IN (0,1)),
 UNIQUE(company_id,code),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS hse_inspection_schedules_scope_idx ON hse_inspection_schedules(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_inspection_schedules_project_id_idx ON hse_inspection_schedules(project_id);
-- An inspection of a machine has the kind SITE and its machine_id.
ALTER TABLE hse_inspections ADD COLUMN schedule_id TEXT REFERENCES hse_inspection_schedules(id);
ALTER TABLE hse_inspections ADD COLUMN machine_id TEXT REFERENCES plant_machines(id);
ALTER TABLE hse_inspections ADD COLUMN list_version INTEGER CHECK(list_version>0);
ALTER TABLE hse_inspections ADD COLUMN started_at TEXT;
CREATE INDEX IF NOT EXISTS hse_inspections_schedule_id_idx ON hse_inspections(schedule_id,project_id,done_at);
CREATE INDEX IF NOT EXISTS hse_inspections_machine_id_idx ON hse_inspections(machine_id);
-- A change for every project goes to the Project Director after the Safety Manager.
ALTER TABLE hse_checklist_changes ADD COLUMN company_wide INTEGER NOT NULL DEFAULT 0 CHECK(company_wide IN (0,1));
CREATE INDEX IF NOT EXISTS hse_checklist_changes_type_idx ON hse_checklist_changes(company_id,type_code,state);
-- The values that were entered on lines with a limit: { key: thousandths }.
ALTER TABLE hse_permits ADD COLUMN line_values_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE hse_observations ADD COLUMN action_needed TEXT;
ALTER TABLE hse_observations ADD COLUMN inspection_id TEXT REFERENCES hse_inspections(id);
ALTER TABLE hse_observations ADD COLUMN line_key TEXT;
ALTER TABLE hse_observations ADD COLUMN equipment_id TEXT REFERENCES hse_equipment(id);
CREATE INDEX IF NOT EXISTS hse_observations_inspection_id_idx ON hse_observations(inspection_id);
CREATE INDEX IF NOT EXISTS hse_observations_equipment_id_idx ON hse_observations(equipment_id);
CREATE INDEX IF NOT EXISTS hse_observations_rule_idx ON hse_observations(project_id,rule_code,day);
UPDATE wf_definitions SET active=0 WHERE id='HSE_CHECKLIST_CHANGE:1' AND created_by='migration' AND active=1;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('HSE_CHECKLIST_CHANGE:2','HSE_CHECKLIST_CHANGE',2,'[{"code": "HSEMGR", "role": "HSEMGR", "label": "Safety Manager"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "companyWide", "equals": true}, "reason": "Only for this project"}]',0,'2027-01-03','migration','2027-01-03','migration') ON CONFLICT DO NOTHING;
UPDATE wf_definitions SET active=1 WHERE id='HSE_CHECKLIST_CHANGE:2' AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_definitions d WHERE d.chain=wf_definitions.chain AND d.active=1);
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/hse/inspection-schedules','Safety',8,'Safety inspections','hse.inspection.view','site','ff.hse.p2107',1,15.2,'2027-01-03','2027-01-03','migration','migration'),
('/hse/scaffolds','Safety',8,'Scaffolds','hse.inspection.view','site','ff.hse.p2107',1,16.2,'2027-01-03','2027-01-03','migration','migration'),
('/hse/equipment','Safety',8,'Safety equipment','hse.inspection.view','site','ff.hse.p2107',1,16.4,'2027-01-03','2027-01-03','migration','migration'),
('/hse/checklist-settings','Safety',8,'Safety checklists','hse.inspection.view','site','ff.hse.p2107',1,16.6,'2027-01-03','2027-01-03','migration','migration') ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET label='Safety observations' WHERE id='/hse/observations' AND label='Inspections and observations' AND created_by='migration';
