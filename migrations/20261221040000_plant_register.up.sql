CREATE TABLE IF NOT EXISTS plant_machines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL, code TEXT NOT NULL, site_tag TEXT NOT NULL, name TEXT NOT NULL,
 hired INTEGER NOT NULL CHECK(hired IN (0,1)), on_site INTEGER NOT NULL CHECK(on_site IN (0,1)),
 working INTEGER NOT NULL CHECK(working IN (0,1) AND working<=on_site),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(company_id,code), UNIQUE(company_id,project_id,site_tag),
 UNIQUE(company_id,project_id,id), FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS plant_fleet_project ON plant_machines(project_id,company_id,deleted_at);
CREATE TABLE IF NOT EXISTS plant_records (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 machine_id TEXT NOT NULL, number TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('repair','shift','insurance','fitness','fuel','rent')),
 due_on TEXT NOT NULL, owner_id TEXT REFERENCES iam_users(id), step TEXT CHECK(step IN ('Reported','Checked','Certified')),
 fault TEXT, meter_milli INTEGER CHECK(meter_milli>=0),
 litres_per_hour_milli INTEGER CHECK(litres_per_hour_milli>=0), limit_milli INTEGER CHECK(limit_milli>0),
 rental_days INTEGER CHECK(rental_days BETWEEN 1 AND 31),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(company_id,number),
 CHECK((owner_id IS NULL) = (step IS NULL)),
 CHECK((kind='fuel') = (litres_per_hour_milli IS NOT NULL) AND (kind='fuel') = (limit_milli IS NOT NULL)),
 CHECK((kind='shift') = (meter_milli IS NOT NULL)),
 CHECK((kind='repair') = (fault IS NOT NULL)),
 CHECK((kind='rent') = (rental_days IS NOT NULL)),
 FOREIGN KEY(company_id,project_id,machine_id) REFERENCES plant_machines(company_id,project_id,id)
);
CREATE INDEX IF NOT EXISTS plant_records_project ON plant_records(project_id,company_id,kind,due_on);
CREATE INDEX IF NOT EXISTS plant_records_machine ON plant_records(machine_id,company_id);
CREATE INDEX IF NOT EXISTS plant_records_owner ON plant_records(owner_id,company_id);
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
SELECT 'ff.plant.register:'||scope||':'||target,'ff.plant.register',scope,target,enabled,'20261221040000_plant_register','2026-12-21','migration','2026-12-21','migration'
FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
WHERE true ON CONFLICT DO NOTHING;
