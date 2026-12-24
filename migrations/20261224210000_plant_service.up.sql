-- ERP-019: what an outside service engineer did on a machine, and the certificate of it.
CREATE TABLE IF NOT EXISTS plant_service_visits (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 number TEXT NOT NULL, project_id TEXT NOT NULL, machine_id TEXT NOT NULL,
 reason TEXT NOT NULL CHECK(reason IN ('BREAKDOWN','SCHEDULED','WARRANTY','INSPECTION','OTHER')),
 fault_group TEXT NOT NULL CHECK(fault_group IN ('ENGINE','HYDRAULIC','ELECTRICAL','TRANSMISSION','TYRES','STRUCTURE','OTHER')),
 fault TEXT NOT NULL,
 repair_id TEXT REFERENCES plant_records(id), plan_id TEXT REFERENCES plant_pm_plans(id),
 job_id TEXT REFERENCES plant_actions(id), previous_id TEXT REFERENCES plant_service_visits(id),
 firm_name TEXT, firm_phone TEXT, firm_gstin TEXT, engineer_name TEXT, engineer_phone TEXT,
 called_at TEXT, planned_on TEXT, estimate_paise INTEGER CHECK(estimate_paise>=0),
 payer TEXT NOT NULL DEFAULT 'WE' CHECK(payer IN ('WE','OWNER','WARRANTY')),
 urgent INTEGER NOT NULL DEFAULT 0 CHECK(urgent IN (0,1)), urgent_reason TEXT,
 arrived_at TEXT, left_at TEXT, meter_milli INTEGER CHECK(meter_milli>=0), work_done TEXT,
 result TEXT CHECK(result IN ('COMPLETED','PARTLY','NOT')), remaining TEXT, next_on TEXT,
 operator_works INTEGER CHECK(operator_works IN (0,1)), operator_id TEXT, operator_name TEXT, operator_at TEXT, operator_skip TEXT,
 authorised_at TEXT, certified_at TEXT,
 CHECK(urgent=0 OR urgent_reason IS NOT NULL), CHECK(left_at IS NULL OR left_at>=arrived_at),
 CHECK(result IS NULL OR result='COMPLETED' OR (remaining IS NOT NULL AND next_on IS NOT NULL)),
 UNIQUE(company_id,number), UNIQUE(company_id,project_id,id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 FOREIGN KEY(company_id,project_id,machine_id) REFERENCES plant_machines(company_id,project_id,id)
);
CREATE INDEX IF NOT EXISTS plant_service_visits_project ON plant_service_visits(project_id,company_id,created_at);
CREATE INDEX IF NOT EXISTS plant_service_visits_machine ON plant_service_visits(machine_id,company_id,fault_group);
CREATE INDEX IF NOT EXISTS plant_service_visits_repair ON plant_service_visits(repair_id);
CREATE INDEX IF NOT EXISTS plant_service_visits_plan ON plant_service_visits(plan_id);
CREATE INDEX IF NOT EXISTS plant_service_visits_job ON plant_service_visits(job_id);
CREATE INDEX IF NOT EXISTS plant_service_visits_previous ON plant_service_visits(previous_id);
CREATE TABLE IF NOT EXISTS plant_service_parts (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 visit_id TEXT NOT NULL REFERENCES plant_service_visits(id), position INTEGER NOT NULL,
 name TEXT NOT NULL, quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 condition TEXT NOT NULL CHECK(condition IN ('NEW','REPAIRED')),
 old_part TEXT NOT NULL CHECK(old_part IN ('KEPT','TAKEN','SCRAPPED')),
 source TEXT NOT NULL CHECK(source IN ('FIRM','STORES','CASH'))
);
CREATE INDEX IF NOT EXISTS plant_service_parts_visit ON plant_service_parts(visit_id,company_id);
CREATE INDEX IF NOT EXISTS plant_service_parts_company ON plant_service_parts(company_id);
ALTER TABLE plant_rate_settings ADD COLUMN came_again_days INTEGER NOT NULL DEFAULT 30;
INSERT INTO plant_paper_types(id,label,created_at,created_by,updated_at,updated_by) VALUES('AMC','AMC','2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('PLANT_SERVICE_CALL:1','PLANT_SERVICE_CALL',1,'[{"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "makerIsPm", "equals": false}, "reason": "The Project Manager made the record", "dueHours": 48}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "makerIsPm", "equals": true}, "reason": "Not needed", "dueHours": 48}]',1,'2026-12-24','migration','2026-12-24','migration'),
('PLANT_SERVICE_VISIT:1','PLANT_SERVICE_VISIT',1,'[{"code": "PMSUP", "role": "PMSUP", "label": "Plant and Machinery Supervisor", "when": {"field": "makerIsSupervisor", "equals": false}, "reason": "The supervisor made the record", "dueHours": 48}, {"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "makerIsPm", "equals": false}, "reason": "The Project Manager made the record", "dueHours": 48}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "noApproverLeft", "equals": true}, "reason": "Not needed", "dueHours": 48}]',1,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.plant.p1709:default:*','ff.plant.p1709','default','*',0,'20261224210000_plant_service','2026-12-24','migration','2026-12-24','migration'),
('ff.plant.p1709:environment:development','ff.plant.p1709','environment','development',1,'20261224210000_plant_service','2026-12-24','migration','2026-12-24','migration'),
('ff.plant.p1709:environment:test','ff.plant.p1709','environment','test',1,'20261224210000_plant_service','2026-12-24','migration','2026-12-24','migration')
ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/plant/service-visits','Plant',15,'Service engineer visits','plant.service.view','folder','ff.plant.p1709',1,45,'2026-12-24','2026-12-24','migration','migration')
ON CONFLICT DO NOTHING;
