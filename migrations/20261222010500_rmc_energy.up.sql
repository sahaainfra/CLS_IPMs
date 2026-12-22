CREATE TABLE IF NOT EXISTS rmc_plant_settings (
 id TEXT PRIMARY KEY,
 company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL,
 plant_id TEXT NOT NULL REFERENCES rmc_plants(id),
 site_id TEXT NOT NULL REFERENCES proj_sites(id),
 dg_id TEXT REFERENCES plant_machines(id),
 code TEXT NOT NULL,region TEXT NOT NULL,dg_kva_milli INTEGER,load_pct_milli INTEGER,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,plant_id)
);
CREATE INDEX IF NOT EXISTS rmc_plant_settings_company_id_idx ON rmc_plant_settings(company_id,project_id);
CREATE INDEX IF NOT EXISTS rmc_plant_settings_project_id_idx ON rmc_plant_settings(project_id);
CREATE INDEX IF NOT EXISTS rmc_plant_settings_plant_id_idx ON rmc_plant_settings(plant_id);
CREATE INDEX IF NOT EXISTS rmc_plant_settings_site_id_idx ON rmc_plant_settings(site_id);
CREATE INDEX IF NOT EXISTS rmc_plant_settings_dg_id_idx ON rmc_plant_settings(dg_id);
CREATE TABLE IF NOT EXISTS hse_esg_readings (
 id TEXT PRIMARY KEY,
 company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL,
 plant_id TEXT NOT NULL REFERENCES rmc_plants(id),
 site_id TEXT NOT NULL REFERENCES proj_sites(id),
 file_id TEXT NOT NULL REFERENCES core_files(id),
 metric TEXT NOT NULL CHECK(metric='ELECTRICITY'),meter_kind TEXT NOT NULL CHECK(meter_kind IN ('GRID','DG')),
 day TEXT NOT NULL, meter_value INTEGER NOT NULL CHECK(meter_value>=0),kwh_milli INTEGER NOT NULL CHECK(kwh_milli>=0),changed INTEGER NOT NULL, reason TEXT,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,file_id)
);
CREATE INDEX IF NOT EXISTS hse_esg_readings_company_id_idx ON hse_esg_readings(company_id,project_id,plant_id,meter_kind,day);
CREATE INDEX IF NOT EXISTS hse_esg_readings_project_id_idx ON hse_esg_readings(project_id);
CREATE INDEX IF NOT EXISTS hse_esg_readings_plant_id_idx ON hse_esg_readings(plant_id);
CREATE INDEX IF NOT EXISTS hse_esg_readings_site_id_idx ON hse_esg_readings(site_id);
CREATE INDEX IF NOT EXISTS hse_esg_readings_file_id_idx ON hse_esg_readings(file_id);
CREATE TABLE IF NOT EXISTS hr_employee_plants (
 id TEXT PRIMARY KEY,
 company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL,
 plant_id TEXT NOT NULL REFERENCES rmc_plants(id),
 employee_id TEXT NOT NULL REFERENCES hr_people(id),
 role TEXT NOT NULL,from_day TEXT NOT NULL,to_day TEXT,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,employee_id,plant_id,from_day)
);
CREATE INDEX IF NOT EXISTS hr_employee_plants_company_id_idx ON hr_employee_plants(company_id,project_id);
CREATE INDEX IF NOT EXISTS hr_employee_plants_project_id_idx ON hr_employee_plants(project_id);
CREATE INDEX IF NOT EXISTS hr_employee_plants_plant_id_idx ON hr_employee_plants(plant_id);
CREATE INDEX IF NOT EXISTS hr_employee_plants_employee_id_idx ON hr_employee_plants(employee_id);
CREATE TABLE IF NOT EXISTS rmc_cost_periods (
 id TEXT PRIMARY KEY,
 company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL,
 plant_id TEXT NOT NULL REFERENCES rmc_plants(id),
 month TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('OPEN','CLOSED')),snapshot TEXT,reason TEXT,closed_at TEXT,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,plant_id,month)
);
CREATE INDEX IF NOT EXISTS rmc_cost_periods_company_id_idx ON rmc_cost_periods(company_id,project_id);
CREATE INDEX IF NOT EXISTS rmc_cost_periods_project_id_idx ON rmc_cost_periods(project_id);
CREATE INDEX IF NOT EXISTS rmc_cost_periods_plant_id_idx ON rmc_cost_periods(plant_id);
CREATE TABLE IF NOT EXISTS rmc_cost_lines (
 id TEXT PRIMARY KEY,
 company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL,
 period_id TEXT NOT NULL REFERENCES rmc_cost_periods(id),
 employee_id TEXT REFERENCES hr_people(id),
 kind TEXT NOT NULL CHECK(kind IN ('MATERIAL','POWER','FUEL','LABOUR','MAINTENANCE','DEPRECIATION','OVERHEAD')),
 grade TEXT,volume_milli INTEGER,amount_paise INTEGER NOT NULL CHECK(amount_paise>=0),source TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS rmc_cost_lines_company_id_idx ON rmc_cost_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS rmc_cost_lines_project_id_idx ON rmc_cost_lines(project_id);
CREATE INDEX IF NOT EXISTS rmc_cost_lines_period_id_idx ON rmc_cost_lines(period_id);
CREATE INDEX IF NOT EXISTS rmc_cost_lines_employee_id_idx ON rmc_cost_lines(employee_id);
CREATE TABLE IF NOT EXISTS rmc_machine_hours (
 id TEXT PRIMARY KEY,
 company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL,
 plant_id TEXT NOT NULL REFERENCES rmc_plants(id),
 machine_id TEXT NOT NULL REFERENCES plant_machines(id),
 pour_id TEXT REFERENCES rmc_pours(id),
 day TEXT NOT NULL,hours_milli INTEGER NOT NULL CHECK(hours_milli>0),kind TEXT NOT NULL CHECK(kind IN ('DGS','PUMP')),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS rmc_machine_hours_company_id_idx ON rmc_machine_hours(company_id,project_id,plant_id,day);
CREATE INDEX IF NOT EXISTS rmc_machine_hours_project_id_idx ON rmc_machine_hours(project_id);
CREATE INDEX IF NOT EXISTS rmc_machine_hours_plant_id_idx ON rmc_machine_hours(plant_id);
CREATE INDEX IF NOT EXISTS rmc_machine_hours_machine_id_idx ON rmc_machine_hours(machine_id);
CREATE INDEX IF NOT EXISTS rmc_machine_hours_pour_id_idx ON rmc_machine_hours(pour_id);
CREATE TABLE IF NOT EXISTS est_rate_sources (
 id TEXT PRIMARY KEY,
 company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL,
 rate_id TEXT NOT NULL REFERENCES mdm_catalog(id),
 plant_id TEXT REFERENCES rmc_plants(id),
 machine_id TEXT REFERENCES plant_machines(id),
 source_kind TEXT NOT NULL,region TEXT NOT NULL,month TEXT NOT NULL,grade TEXT,hsn TEXT,gst_code TEXT,unit TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,plant_id,month,grade)
);
CREATE INDEX IF NOT EXISTS est_rate_sources_company_id_idx ON est_rate_sources(company_id,project_id);
CREATE INDEX IF NOT EXISTS est_rate_sources_project_id_idx ON est_rate_sources(project_id);
CREATE INDEX IF NOT EXISTS est_rate_sources_rate_id_idx ON est_rate_sources(rate_id);
CREATE INDEX IF NOT EXISTS est_rate_sources_plant_id_idx ON est_rate_sources(plant_id);
CREATE INDEX IF NOT EXISTS est_rate_sources_machine_id_idx ON est_rate_sources(machine_id);
CREATE UNIQUE INDEX IF NOT EXISTS est_rate_source_record ON est_rate_sources(rate_id);
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
 SELECT 'ff.hse.p1905:' || scope || ':' || target,'ff.hse.p1905',scope,target,enabled,'20261222010500_rmc_energy','2026-12-22','migration','2026-12-22','migration'
 FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
 WHERE true ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
 SELECT 'ff.est.register:' || scope || ':' || target,'ff.est.register',scope,target,enabled,'20261222010500_rmc_energy','2026-12-22','migration','2026-12-22','migration'
 FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
 WHERE true ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
VALUES('/rmc/power-staff','Batching Plant',16,'Materials, power and staff','rmc.cost.view','folder','ff.rmc.p2003',1,35,'2026-12-22','2026-12-22','migration','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
VALUES('/est/rates','Estimates',17,'Rate library','est.rate.view','folder','ff.est.register',1,1,'2026-12-22','2026-12-22','migration','migration') ON CONFLICT DO NOTHING;
