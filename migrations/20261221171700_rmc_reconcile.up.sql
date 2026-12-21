ALTER TABLE rmc_mix_designs ADD COLUMN water INTEGER CHECK(water>=0);

CREATE TABLE IF NOT EXISTS inv_issues (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 store_id TEXT NOT NULL REFERENCES proj_stores(id), item_id TEXT NOT NULL REFERENCES mdm_items(id),
 plant_id TEXT REFERENCES rmc_plants(id), batch_id TEXT REFERENCES rmc_batches(id),
 day TEXT NOT NULL, quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0), unit TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS inv_issues_scope ON inv_issues(company_id,project_id,plant_id,day);
CREATE INDEX IF NOT EXISTS inv_issues_project ON inv_issues(project_id);
CREATE INDEX IF NOT EXISTS inv_issues_plant ON inv_issues(plant_id,day,item_id);
CREATE INDEX IF NOT EXISTS inv_issues_store ON inv_issues(store_id);
CREATE INDEX IF NOT EXISTS inv_issues_item ON inv_issues(item_id);
CREATE INDEX IF NOT EXISTS inv_issues_batch ON inv_issues(batch_id);

CREATE TABLE IF NOT EXISTS rmc_silos (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 plant_id TEXT NOT NULL REFERENCES rmc_plants(id), item_id TEXT REFERENCES mdm_items(id),
 material TEXT NOT NULL, name TEXT NOT NULL, stock_milli INTEGER NOT NULL CHECK(stock_milli>=0), measured_on TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS rmc_silos_scope ON rmc_silos(company_id,project_id);
CREATE INDEX IF NOT EXISTS rmc_silos_project ON rmc_silos(project_id);
CREATE INDEX IF NOT EXISTS rmc_silos_plant ON rmc_silos(plant_id,material);
CREATE INDEX IF NOT EXISTS rmc_silos_item ON rmc_silos(item_id);
CREATE TABLE IF NOT EXISTS rmc_scales (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 plant_id TEXT NOT NULL REFERENCES rmc_plants(id), material TEXT NOT NULL, name TEXT NOT NULL, calibrated_on TEXT NOT NULL, due_on TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS rmc_scales_scope ON rmc_scales(company_id,project_id);
CREATE INDEX IF NOT EXISTS rmc_scales_project ON rmc_scales(project_id);
CREATE INDEX IF NOT EXISTS rmc_scales_plant ON rmc_scales(plant_id,material);
UPDATE ui_navigation_entries SET permission='rmc.consumption.view' WHERE id='/rmc/consumption';
