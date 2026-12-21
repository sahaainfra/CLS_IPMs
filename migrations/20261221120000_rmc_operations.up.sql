CREATE TABLE IF NOT EXISTS rmc_plants(
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),project_id TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 name TEXT NOT NULL,output_milli INTEGER NOT NULL CHECK(output_milli>0),mixer_milli INTEGER NOT NULL CHECK(mixer_milli>0),UNIQUE(company_id,project_id,name),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS rmc_plants_project_id_idx ON rmc_plants(project_id,company_id);
CREATE TABLE IF NOT EXISTS rmc_mix_designs(
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),project_id TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 number TEXT NOT NULL,grade TEXT NOT NULL,cement INTEGER NOT NULL,stone20 INTEGER NOT NULL,stone10 INTEGER NOT NULL,sand INTEGER NOT NULL,admixture INTEGER NOT NULL,UNIQUE(company_id,number),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS rmc_mix_designs_project_id_idx ON rmc_mix_designs(project_id,company_id);
CREATE TABLE IF NOT EXISTS rmc_rates(
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),project_id TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 grade TEXT NOT NULL,day TEXT NOT NULL,rate_paise INTEGER NOT NULL CHECK(rate_paise>0),UNIQUE(company_id,project_id,grade,day),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS rmc_rates_project_id_idx ON rmc_rates(project_id,company_id);
ALTER TABLE rmc_pours ADD COLUMN plant_id TEXT REFERENCES rmc_plants(id);
CREATE INDEX IF NOT EXISTS rmc_pours_plant_id_idx ON rmc_pours(plant_id,company_id);
ALTER TABLE rmc_pours ADD COLUMN mix_id TEXT REFERENCES rmc_mix_designs(id);
CREATE INDEX IF NOT EXISTS rmc_pours_mix_id_idx ON rmc_pours(mix_id,company_id);
ALTER TABLE rmc_pours ADD COLUMN equipment_id TEXT REFERENCES plant_machines(id);
CREATE INDEX IF NOT EXISTS rmc_pours_equipment_id_idx ON rmc_pours(equipment_id,company_id);
ALTER TABLE rmc_pours ADD COLUMN site_id TEXT REFERENCES proj_sites(id);
CREATE INDEX IF NOT EXISTS rmc_pours_site_id_idx ON rmc_pours(site_id,company_id);
ALTER TABLE rmc_pours ADD COLUMN placement TEXT;
ALTER TABLE rmc_pours ADD COLUMN slump_milli INTEGER;
ALTER TABLE rmc_pours ADD COLUMN slot TEXT;
ALTER TABLE rmc_pours ADD COLUMN production_state TEXT;
ALTER TABLE rmc_batches ADD COLUMN plant_id TEXT REFERENCES rmc_plants(id);
CREATE INDEX IF NOT EXISTS rmc_batches_plant_id_idx ON rmc_batches(plant_id,company_id);
ALTER TABLE rmc_batches ADD COLUMN mix_id TEXT REFERENCES rmc_mix_designs(id);
CREATE INDEX IF NOT EXISTS rmc_batches_mix_id_idx ON rmc_batches(mix_id,company_id);
ALTER TABLE rmc_batches ADD COLUMN pour_id TEXT REFERENCES rmc_pours(id);
CREATE INDEX IF NOT EXISTS rmc_batches_pour_id_idx ON rmc_batches(pour_id,company_id);
ALTER TABLE rmc_batches ADD COLUMN approval TEXT;
ALTER TABLE rmc_batches ADD COLUMN actual_json TEXT;
ALTER TABLE rmc_tickets ADD COLUMN plant_id TEXT REFERENCES rmc_plants(id);
CREATE INDEX IF NOT EXISTS rmc_tickets_plant_id_idx ON rmc_tickets(plant_id,company_id);
ALTER TABLE rmc_tickets ADD COLUMN pour_id TEXT REFERENCES rmc_pours(id);
CREATE INDEX IF NOT EXISTS rmc_tickets_pour_id_idx ON rmc_tickets(pour_id,company_id);
ALTER TABLE rmc_tickets ADD COLUMN batch_id TEXT REFERENCES rmc_batches(id);
CREATE INDEX IF NOT EXISTS rmc_tickets_batch_id_idx ON rmc_tickets(batch_id,company_id);
ALTER TABLE rmc_tickets ADD COLUMN equipment_id TEXT REFERENCES plant_machines(id);
CREATE INDEX IF NOT EXISTS rmc_tickets_equipment_id_idx ON rmc_tickets(equipment_id,company_id);
ALTER TABLE rmc_tickets ADD COLUMN truck_no TEXT;
ALTER TABLE rmc_tickets ADD COLUMN driver TEXT;
ALTER TABLE rmc_tickets ADD COLUMN state TEXT;
ALTER TABLE rmc_tickets ADD COLUMN departed_at TEXT;
ALTER TABLE rmc_tickets ADD COLUMN arrived_at TEXT;
ALTER TABLE rmc_tickets ADD COLUMN unload_start TEXT;
ALTER TABLE rmc_tickets ADD COLUMN unload_end TEXT;
ALTER TABLE rmc_tickets ADD COLUMN received_at TEXT;
ALTER TABLE rmc_tickets ADD COLUMN rejected_at TEXT;
ALTER TABLE rmc_tickets ADD COLUMN reason TEXT;
ALTER TABLE rmc_tickets ADD COLUMN accepted_milli INTEGER;
ALTER TABLE rmc_tickets ADD COLUMN rejected_milli INTEGER;
ALTER TABLE rmc_tickets ADD COLUMN returned_milli INTEGER;
ALTER TABLE rmc_tickets ADD COLUMN wasted_milli INTEGER;
ALTER TABLE rmc_tickets ADD COLUMN slump_milli INTEGER;
ALTER TABLE rmc_tickets ADD COLUMN temperature_milli INTEGER;
ALTER TABLE rmc_tickets ADD COLUMN cubes INTEGER;
ALTER TABLE rmc_tickets ADD COLUMN pour_file_id TEXT REFERENCES core_files(id);
CREATE INDEX IF NOT EXISTS rmc_tickets_pour_file_id_idx ON rmc_tickets(pour_file_id,company_id);
CREATE TABLE IF NOT EXISTS rmc_pour_machines(
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),project_id TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 pour_id TEXT NOT NULL REFERENCES rmc_pours(id),equipment_id TEXT NOT NULL REFERENCES plant_machines(id),UNIQUE(company_id,pour_id,equipment_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS rmc_pour_machines_project_id_idx ON rmc_pour_machines(project_id,company_id);
CREATE INDEX IF NOT EXISTS rmc_pour_machines_pour_id_idx ON rmc_pour_machines(pour_id,company_id);
CREATE INDEX IF NOT EXISTS rmc_pour_machines_equipment_id_idx ON rmc_pour_machines(equipment_id,company_id);
CREATE TABLE IF NOT EXISTS rmc_ticket_events(
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),project_id TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 ticket_id TEXT NOT NULL REFERENCES rmc_tickets(id),kind TEXT NOT NULL,event_at TEXT NOT NULL,UNIQUE(company_id,ticket_id,kind),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS rmc_ticket_events_project_id_idx ON rmc_ticket_events(project_id,company_id);
CREATE INDEX IF NOT EXISTS rmc_ticket_events_ticket_id_idx ON rmc_ticket_events(ticket_id,company_id);
CREATE UNIQUE INDEX IF NOT EXISTS rmc_one_open_truck ON rmc_tickets(company_id,equipment_id) WHERE state IN ('DISPATCHED','ARRIVED') AND deleted_at IS NULL;
INSERT INTO wf_definitions(id,created_at,updated_at,created_by,updated_by,chain,revision,active,steps)
VALUES('RMC_REQUISITION:1','2026-12-21','2026-12-21','migration','migration','RMC_REQUISITION',1,1,'[{"code": "QC", "role": "QCE", "label": "QC"}, {"code": "PM", "role": "PM", "label": "PM"}, {"code": "PLANT", "role": "PLANTMGR", "label": "PLANT"}]') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES('/rmc/control','Batching Plant',16,'Plant control room','rmc.requisition.view','folder','ff.rmc.p2002',1,23,'2026-12-21','2026-12-21','migration','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES('/rmc/plants','Batching Plant',16,'Batching Plants','rmc.register.view','folder','ff.rmc.p2003',1,29,'2026-12-21','2026-12-21','migration','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES('/rmc/mix-designs','Batching Plant',16,'Mix Designs','rmc.register.view','folder','ff.rmc.p2003',1,30,'2026-12-21','2026-12-21','migration','migration') ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET menu=1,label='Concrete Requisitions',permission='rmc.requisition.view' WHERE id='/rmc/requisitions';
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES('/rmc/production','Batching Plant',16,'Production Schedule','rmc.register.view','folder','ff.rmc.p2003',1,32,'2026-12-21','2026-12-21','migration','migration') ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET menu=1,label='Batch Records',permission='rmc.register.view' WHERE id='/rmc/batches';
UPDATE ui_navigation_entries SET menu=1,label='Delivery Tickets',permission='rmc.register.view' WHERE id='/rmc/delivery-tickets';
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES('/rmc/receipt','Batching Plant',16,'Ticket Receipt at Site','rmc.ticket.view','folder','ff.rmc.p2005',1,35,'2026-12-21','2026-12-21','migration','migration') ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET menu=1,label='Theoretical vs Actual Consumption',permission='rmc.register.view' WHERE id='/rmc/consumption';
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES('/rmc/costing','Batching Plant',16,'Batching Plant Costing','rmc.cost.view','folder','ff.rmc.p2004',1,37,'2026-12-21','2026-12-21','migration','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES('/rmc/cost-report','Batching Plant',16,'Cost per m³ by Grade','rmc.cost.view','folder','ff.rmc.p2004',1,38,'2026-12-21','2026-12-21','migration','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES('/rmc/transfer-rates','Batching Plant',16,'Internal Transfer Rates','rmc.cost.view','folder','ff.rmc.p2004',1,39,'2026-12-21','2026-12-21','migration','migration') ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET permission='rmc.requisition.view' WHERE id='/rmc/home';
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
SELECT flag||':'||scope||':'||target,flag,scope,target,enabled,'20261221120000_rmc_operations','2026-12-21','migration','2026-12-21','migration'
FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
CROSS JOIN (SELECT 'ff.rmc.p2003' AS flag UNION ALL SELECT 'ff.rmc.p2004' UNION ALL SELECT 'ff.rmc.p2005') AS parts
WHERE true ON CONFLICT DO NOTHING;
