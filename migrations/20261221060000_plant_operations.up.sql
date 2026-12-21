CREATE TABLE IF NOT EXISTS plant_entries (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('equipment','requisitions','allocations','logs','fuel-issue','fuel-dip')),
 number TEXT NOT NULL, day TEXT NOT NULL, through_on TEXT, note TEXT NOT NULL,
 machine_id TEXT, store_id TEXT REFERENCES proj_stores(id), request_id TEXT,
 site_tag TEXT, hired INTEGER CHECK(hired IN (0,1)), shift TEXT CHECK(shift IN ('Day','Night')),
 opening_milli INTEGER CHECK(opening_milli>=0), closing_milli INTEGER CHECK(closing_milli>=opening_milli),
 available_milli INTEGER CHECK(available_milli BETWEEN 1 AND 24000),
 litres_milli INTEGER CHECK(litres_milli>=0),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(company_id,number), UNIQUE(company_id,project_id,id),
 CHECK((kind IN ('allocations','logs','fuel-issue'))=(machine_id IS NOT NULL)),
 CHECK((kind IN ('fuel-issue','fuel-dip'))=(store_id IS NOT NULL)),
 CHECK((store_id IS NULL)=(litres_milli IS NULL)),
 CHECK((kind='logs')=(shift IS NOT NULL)),
 CHECK(through_on IS NULL OR through_on>=day),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 FOREIGN KEY(company_id,project_id,machine_id) REFERENCES plant_machines(company_id,project_id,id),
 FOREIGN KEY(company_id,project_id,request_id) REFERENCES plant_entries(company_id,project_id,id)
);
CREATE INDEX IF NOT EXISTS plant_entries_scope ON plant_entries(project_id,company_id,kind,day);
CREATE INDEX IF NOT EXISTS plant_entries_machine ON plant_entries(machine_id,company_id,day);
CREATE INDEX IF NOT EXISTS plant_entries_store ON plant_entries(store_id,company_id,day);
CREATE INDEX IF NOT EXISTS plant_entries_request ON plant_entries(request_id,company_id);
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
SELECT flag||':'||scope||':'||target,flag,scope,target,enabled,'20261221060000_plant_operations','2026-12-21','migration','2026-12-21','migration'
FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
CROSS JOIN (SELECT 'ff.plant.p1702' AS flag UNION ALL SELECT 'ff.plant.p1703' UNION ALL SELECT 'ff.plant.p1704') AS parts
WHERE true ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/plant/equipment','Plant',15,'Equipment Register','plant.register.view','folder','ff.plant.p1702',1,26,'2026-12-21','2026-12-21','migration','migration'),
('/plant/equipment/new','Plant',15,'New Equipment','plant.machine.create','folder','ff.plant.p1702',1,27,'2026-12-21','2026-12-21','migration','migration'),
('/plant/requisitions','Plant',15,'Equipment Requisitions','plant.register.view','folder','ff.plant.p1702',1,28,'2026-12-21','2026-12-21','migration','migration'),
('/plant/requisitions/new','Plant',15,'New Equipment Requisition','plant.machine.create','folder','ff.plant.p1702',1,29,'2026-12-21','2026-12-21','migration','migration'),
('/plant/allocations','Plant',15,'Equipment Allocations','plant.allocation.view','folder','ff.plant.p1702',1,30,'2026-12-21','2026-12-21','migration','migration'),
('/plant/allocations/new','Plant',15,'New Allocation','plant.machine.create','folder','ff.plant.p1702',1,31,'2026-12-21','2026-12-21','migration','migration'),
('/plant/gantt','Plant',15,'Equipment Availability Gantt','plant.allocation.view','folder','ff.plant.p1702',1,32,'2026-12-21','2026-12-21','migration','migration'),
('/plant/log-entry','Plant',15,'Daily Equipment Log','plant.log.create','folder','ff.plant.p1703',1,33,'2026-12-21','2026-12-21','migration','migration'),
('/plant/logs','Plant',15,'Equipment Log Books','plant.register.view','folder','ff.plant.p1703',1,34,'2026-12-21','2026-12-21','migration','migration'),
('/plant/log-verification','Plant',15,'Log Verification','plant.register.view','folder','ff.plant.p1703',1,35,'2026-12-21','2026-12-21','migration','migration'),
('/plant/utilisation','Plant',15,'Utilisation and Availability','plant.register.view','folder','ff.plant.p1703',1,36,'2026-12-21','2026-12-21','migration','migration'),
('/plant/fuel-issue','Plant',15,'Fuel Issue','plant.log.create','folder','ff.plant.p1704',1,37,'2026-12-21','2026-12-21','migration','migration'),
('/plant/fuel-dip','Plant',15,'Tank Dip Entry','plant.log.create','folder','ff.plant.p1704',1,38,'2026-12-21','2026-12-21','migration','migration'),
('/plant/fuel-issues','Plant',15,'Fuel Issues','plant.fuel.report','folder','ff.plant.p1704',1,39,'2026-12-21','2026-12-21','migration','migration'),
('/plant/fuel-tanks','Plant',15,'Fuel Stores','plant.fuel.report','folder','ff.plant.p1704',1,40,'2026-12-21','2026-12-21','migration','migration'),
('/plant/fuel-reports','Plant',15,'Fuel Reports','plant.fuel.report','folder','ff.plant.p1704',1,41,'2026-12-21','2026-12-21','migration','migration'),
('/plant/fuel-anomalies','Plant',15,'Fuel Anomalies','plant.fuel.report','folder','ff.plant.p1704',1,42,'2026-12-21','2026-12-21','migration','migration')
ON CONFLICT DO NOTHING;
