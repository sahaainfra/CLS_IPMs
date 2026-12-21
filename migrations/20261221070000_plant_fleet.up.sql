CREATE TABLE IF NOT EXISTS plant_paper_types (
 id TEXT PRIMARY KEY, company_id TEXT, label TEXT NOT NULL, created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1
);
INSERT INTO plant_paper_types(id,label,created_at,created_by,updated_at,updated_by) VALUES
('RC','Registration certificate','2026-12-21','migration','2026-12-21','migration'),
('INSURANCE','Insurance','2026-12-21','migration','2026-12-21','migration'),
('FITNESS','Fitness','2026-12-21','migration','2026-12-21','migration'),
('PUC','Pollution certificate','2026-12-21','migration','2026-12-21','migration'),
('ROAD_PERMIT','Road permit','2026-12-21','migration','2026-12-21','migration'),
('LOAD_TEST','Load test','2026-12-21','migration','2026-12-21','migration'),
('THIRD_PARTY_INSPECTION','Third-party inspection','2026-12-21','migration','2026-12-21','migration'),
('PURCHASE_INVOICE','Purchase invoice','2026-12-21','migration','2026-12-21','migration'),
('WARRANTY','Warranty','2026-12-21','migration','2026-12-21','migration'),
('HIRE_AGREEMENT','Hire agreement','2026-12-21','migration','2026-12-21','migration'),
('OTHER','Other','2026-12-21','migration','2026-12-21','migration')
ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS plant_profiles (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL, machine_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 make TEXT, model TEXT, serial TEXT, built_year INTEGER, category TEXT, owner_name TEXT, acquired_on TEXT, supplier TEXT, home_base TEXT,
 opening_milli INTEGER CHECK(opening_milli>=0), limit_milli INTEGER CHECK(limit_milli>0), operator_name TEXT, employee_code TEXT, licence TEXT, licence_end TEXT,
 site TEXT, zone TEXT, UNIQUE(company_id,machine_id),
 UNIQUE(company_id,project_id,id),
 FOREIGN KEY(company_id,project_id,machine_id) REFERENCES plant_machines(company_id,project_id,id)
);
CREATE INDEX IF NOT EXISTS plant_profiles_project ON plant_profiles(project_id,company_id,deleted_at);
CREATE INDEX IF NOT EXISTS plant_profiles_machine ON plant_profiles(machine_id,company_id);
CREATE TABLE IF NOT EXISTS plant_documents (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL, machine_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 type TEXT NOT NULL REFERENCES plant_paper_types(id), number TEXT NOT NULL, issued TEXT NOT NULL,
 valid_to TEXT NOT NULL CHECK(valid_to>=issued), issuer TEXT NOT NULL, file_id TEXT NOT NULL UNIQUE REFERENCES core_files(id),
 prior_id TEXT REFERENCES plant_documents(id), source_id TEXT, current_paper INTEGER NOT NULL DEFAULT 0 CHECK(current_paper IN (0,1)),
 UNIQUE(company_id,project_id,id),
 FOREIGN KEY(company_id,project_id,machine_id) REFERENCES plant_machines(company_id,project_id,id)
);
CREATE INDEX IF NOT EXISTS plant_documents_project ON plant_documents(project_id,company_id,deleted_at);
CREATE INDEX IF NOT EXISTS plant_documents_machine ON plant_documents(machine_id,company_id);
CREATE INDEX IF NOT EXISTS plant_documents_type ON plant_documents(type,valid_to);
CREATE INDEX IF NOT EXISTS plant_documents_prior ON plant_documents(prior_id);
CREATE INDEX IF NOT EXISTS plant_documents_due ON plant_documents(company_id,project_id,current_paper,valid_to);
CREATE TABLE IF NOT EXISTS plant_actions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL, machine_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 kind TEXT NOT NULL CHECK(kind IN ('pm-schedule','job-cards','hire-agreements','hire-bill','owning-cost','resource-plans')),
 number TEXT NOT NULL, day TEXT NOT NULL, through_on TEXT, note TEXT NOT NULL, agreement_id TEXT,
 rate_paise INTEGER CHECK(rate_paise>0), owning_paise INTEGER CHECK(owning_paise>=0), operating_paise INTEGER CHECK(operating_paise>=0),
 amount_paise INTEGER CHECK(amount_paise>=0), hours_milli INTEGER CHECK(hours_milli>0), required_units INTEGER CHECK(required_units>0),
 CHECK(through_on IS NULL OR through_on>=day), UNIQUE(company_id,number),
 FOREIGN KEY(company_id,project_id,agreement_id) REFERENCES plant_actions(company_id,project_id,id),
 UNIQUE(company_id,project_id,id),
 FOREIGN KEY(company_id,project_id,machine_id) REFERENCES plant_machines(company_id,project_id,id)
);
CREATE INDEX IF NOT EXISTS plant_actions_project ON plant_actions(project_id,company_id,deleted_at);
CREATE INDEX IF NOT EXISTS plant_actions_machine ON plant_actions(machine_id,company_id);
CREATE INDEX IF NOT EXISTS plant_actions_agreement ON plant_actions(agreement_id);
CREATE INDEX IF NOT EXISTS plant_actions_period ON plant_actions(company_id,project_id,kind,day);
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
SELECT flag||':'||scope||':'||target,flag,scope,target,enabled,'20261221070000_plant_fleet','2026-12-21','migration','2026-12-21','migration'
FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
CROSS JOIN (SELECT 'ff.plant.p1705' AS flag UNION ALL SELECT 'ff.plant.p1706' UNION ALL SELECT 'ff.plant.p1707') AS parts
WHERE true ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET menu=1 WHERE id='/plant/maintenance' AND flag='ff.plant.p1701';
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/plant/pm-schedule','Plant',15,'PM Schedule','plant.register.view','folder','ff.plant.p1705',1,43,'2026-12-21','2026-12-21','migration','migration'),
('/plant/job-cards','Plant',15,'Job Cards','plant.register.view','folder','ff.plant.p1705',1,44,'2026-12-21','2026-12-21','migration','migration'),
('/plant/hire-agreements','Plant',15,'Hire Agreements','plant.fleet.costs','folder','ff.plant.p1706',1,45,'2026-12-21','2026-12-21','migration','migration'),
('/plant/hire-bill','Plant',15,'Compute Hire Bill','plant.fleet.costs','folder','ff.plant.p1706',1,46,'2026-12-21','2026-12-21','migration','migration'),
('/plant/hire-comparison','Plant',15,'Hire Cost vs Owned Cost','plant.fleet.costs','folder','ff.plant.p1706',1,47,'2026-12-21','2026-12-21','migration','migration'),
('/plant/fleet-tower','Plant',15,'Fleet Control Tower','plant.register.view','folder','ff.plant.p1707',1,48,'2026-12-21','2026-12-21','migration','migration'),
('/plant/owning-cost','Plant',15,'Owning and Operating Cost','plant.fleet.costs','folder','ff.plant.p1707',1,49,'2026-12-21','2026-12-21','migration','migration'),
('/plant/replacement','Plant',15,'Replacement Candidates','plant.fleet.costs','folder','ff.plant.p1707',1,50,'2026-12-21','2026-12-21','migration','migration'),
('/plant/capacity','Plant',15,'Resource Capacity Heat-map','plant.allocation.view','folder','ff.plant.p1707',1,51,'2026-12-21','2026-12-21','migration','migration'),
('/plant/shortage-surplus','Plant',15,'Shortage and Surplus','plant.allocation.view','folder','ff.plant.p1707',1,52,'2026-12-21','2026-12-21','migration','migration'),
('/plant/resource-plans','Plant',15,'Resource Plan Scenario','plant.allocation.view','folder','ff.plant.p1707',1,53,'2026-12-21','2026-12-21','migration','migration')
ON CONFLICT DO NOTHING;
