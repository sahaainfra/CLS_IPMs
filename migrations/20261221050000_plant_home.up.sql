CREATE TABLE IF NOT EXISTS plant_weekly_use (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 through_on TEXT NOT NULL, category TEXT NOT NULL, available_minutes INTEGER NOT NULL CHECK(available_minutes>0),
 running_minutes INTEGER NOT NULL CHECK(running_minutes BETWEEN 0 AND available_minutes),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(company_id,project_id,through_on,category), FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- Supplement the original insurance, fitness and running fuel records without changing their constraints.
CREATE TABLE IF NOT EXISTS plant_checks (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 machine_id TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('RC','PUC','permit','load test','idle','running')),
 due_on TEXT NOT NULL, litres_per_hour_milli INTEGER CHECK(litres_per_hour_milli>=0), limit_milli INTEGER CHECK(limit_milli>0),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 CHECK((kind IN ('idle','running'))=(litres_per_hour_milli IS NOT NULL) AND (kind IN ('idle','running'))=(limit_milli IS NOT NULL)),
 FOREIGN KEY(company_id,project_id,machine_id) REFERENCES plant_machines(company_id,project_id,id)
);
CREATE INDEX IF NOT EXISTS plant_checks_scope ON plant_checks(project_id, company_id, due_on);
CREATE INDEX IF NOT EXISTS plant_checks_machine ON plant_checks(machine_id,company_id);
CREATE TABLE IF NOT EXISTS plant_reconciliations (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL, period TEXT NOT NULL,
 issued_milli INTEGER CHECK(issued_milli>=0), dip_consumed_milli INTEGER CHECK(dip_consumed_milli>=0),
 billed_days INTEGER CHECK(billed_days>=0), internal_days INTEGER CHECK(internal_days>=0),
 allocated_days INTEGER CHECK(allocated_days>=0),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(company_id,project_id,period), FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS plant_use_scope ON plant_weekly_use(project_id,company_id,through_on);
CREATE INDEX IF NOT EXISTS plant_checks_company ON plant_checks(company_id,project_id,kind);
CREATE INDEX IF NOT EXISTS plant_reconciliation_scope ON plant_reconciliations(project_id,company_id,period);
UPDATE ui_navigation_entries SET id='/plant/home', label='Machinery', permission='plant.register.view',flag='ff.plant.p1701' WHERE id='/plant';
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/plant/dashboard','Plant',15,'Plant Dashboard','plant.register.view','folder','ff.plant.p1701',0,23,'2026-12-21','2026-12-21','migration','migration'),
('/plant/maintenance','Plant',15,'Maintenance Dashboard','plant.register.view','folder','ff.plant.p1701',0,24,'2026-12-21','2026-12-21','migration','migration'),
('/plant/record','Plant',15,'Machinery record','plant.register.view','folder','ff.plant.p1701',0,25,'2026-12-21','2026-12-21','migration','migration')
ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
SELECT 'ff.plant.p1701:'||scope||':'||target,'ff.plant.p1701',scope,target,enabled,'20261221050000_plant_home','2026-12-21','migration','2026-12-21','migration'
FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
WHERE true ON CONFLICT DO NOTHING;
