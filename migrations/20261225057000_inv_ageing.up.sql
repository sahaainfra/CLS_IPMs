-- Stock ageing and the monthly value reduction. Stock stays at cost: what Finance
-- takes off its value stands in tables of its own.
-- The bands and rates of the company ('ALL') or of an item category. Without a
-- row the defaults of the program count. Rates and floor in hundredths of a percent.
CREATE TABLE IF NOT EXISTS inv_ageing_settings (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 category TEXT NOT NULL,
 slow_days INTEGER NOT NULL DEFAULT 90 CHECK(slow_days>0),
 non_moving_days INTEGER NOT NULL DEFAULT 365,
 slow_rate INTEGER NOT NULL DEFAULT 100 CHECK(slow_rate BETWEEN 0 AND 10000),
 non_moving_rate INTEGER NOT NULL DEFAULT 200 CHECK(non_moving_rate BETWEEN 0 AND 10000),
 floor INTEGER NOT NULL DEFAULT 1000 CHECK(floor BETWEEN 0 AND 10000),
 CHECK(non_moving_days>slow_days)
);
CREATE UNIQUE INDEX IF NOT EXISTS inv_ageing_settings_category_key ON inv_ageing_settings(company_id,category) WHERE deleted_at IS NULL;
-- One document for each project and month.
CREATE TABLE IF NOT EXISTS inv_value_reductions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 month TEXT NOT NULL,
 made_on TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK(state IN ('SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED')),
 amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 posted_on TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS inv_value_reductions_reference_key ON inv_value_reductions(company_id,project_id,reference) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS inv_value_reductions_month_key ON inv_value_reductions(company_id,project_id,month) WHERE deleted_at IS NULL AND state NOT IN ('REJECTED','WITHDRAWN');
CREATE TABLE IF NOT EXISTS inv_value_reduction_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reduction_id TEXT NOT NULL REFERENCES inv_value_reductions(id),
 position INTEGER NOT NULL DEFAULT 0,
 store_id TEXT NOT NULL REFERENCES inv_stores(id),
 item_id TEXT NOT NULL REFERENCES mdm_items(id),
 lot_id TEXT REFERENCES inv_lots(id),
 unit TEXT NOT NULL,
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 band TEXT NOT NULL CHECK(band IN ('SLOW','NON_MOVING')),
 days INTEGER NOT NULL,
 cost_paise INTEGER NOT NULL CHECK(cost_paise>=0),
 before_paise INTEGER NOT NULL CHECK(before_paise>=0),
 amount_paise INTEGER NOT NULL CHECK(amount_paise>=0),
 rate INTEGER NOT NULL,
 floor INTEGER NOT NULL,
 -- What was taken off at the last approval. Stock that left in between takes its
 -- part away.
 posted_paise INTEGER CHECK(posted_paise>=0),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The part of the reduction that left with the stock.
CREATE TABLE IF NOT EXISTS inv_reduction_releases (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 store_id TEXT NOT NULL REFERENCES inv_stores(id),
 item_id TEXT NOT NULL REFERENCES mdm_items(id),
 doc_type TEXT NOT NULL, doc_id TEXT NOT NULL, doc_no TEXT NOT NULL, line_id TEXT NOT NULL,
 moved_on TEXT NOT NULL,
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- Who was told that an item became slow or stopped moving.
CREATE TABLE IF NOT EXISTS inv_ageing_notes (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 store_id TEXT NOT NULL REFERENCES inv_stores(id),
 item_id TEXT NOT NULL REFERENCES mdm_items(id),
 band TEXT NOT NULL CHECK(band IN ('SLOW','NON_MOVING')),
 -- The day of the last movement: a new spell is told again.
 since TEXT NOT NULL,
 user_id TEXT NOT NULL REFERENCES iam_users(id),
 seen_on TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS inv_ageing_notes_once_key ON inv_ageing_notes(company_id,store_id,item_id,band,since,user_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS inv_value_reductions_company_id_project_id_idx ON inv_value_reductions(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_value_reductions_project_id_idx ON inv_value_reductions(project_id);
CREATE INDEX IF NOT EXISTS inv_value_reduction_lines_company_id_project_id_idx ON inv_value_reduction_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_value_reduction_lines_project_id_idx ON inv_value_reduction_lines(project_id);
CREATE INDEX IF NOT EXISTS inv_value_reduction_lines_reduction_id_idx ON inv_value_reduction_lines(reduction_id);
CREATE INDEX IF NOT EXISTS inv_value_reduction_lines_store_id_idx ON inv_value_reduction_lines(store_id);
CREATE INDEX IF NOT EXISTS inv_value_reduction_lines_item_id_idx ON inv_value_reduction_lines(item_id);
CREATE INDEX IF NOT EXISTS inv_value_reduction_lines_lot_id_idx ON inv_value_reduction_lines(lot_id);
CREATE INDEX IF NOT EXISTS inv_reduction_releases_company_id_project_id_idx ON inv_reduction_releases(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_reduction_releases_project_id_idx ON inv_reduction_releases(project_id);
CREATE INDEX IF NOT EXISTS inv_reduction_releases_store_id_idx ON inv_reduction_releases(store_id);
CREATE INDEX IF NOT EXISTS inv_reduction_releases_item_id_idx ON inv_reduction_releases(item_id);
CREATE INDEX IF NOT EXISTS inv_ageing_notes_company_id_project_id_idx ON inv_ageing_notes(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_ageing_notes_project_id_idx ON inv_ageing_notes(project_id);
CREATE INDEX IF NOT EXISTS inv_ageing_notes_store_id_idx ON inv_ageing_notes(store_id);
CREATE INDEX IF NOT EXISTS inv_ageing_notes_item_id_idx ON inv_ageing_notes(item_id);
CREATE INDEX IF NOT EXISTS inv_ageing_notes_user_id_idx ON inv_ageing_notes(user_id);
ALTER TABLE inv_adjustment_lines ADD COLUMN released_paise INTEGER NOT NULL DEFAULT 0;
-- The account that stands against the stock account. Finance sets it through a
-- change request.
ALTER TABLE fin_category_mappings ADD COLUMN provision_account_id TEXT REFERENCES fin_accounts(id);
CREATE INDEX IF NOT EXISTS fin_category_mappings_provision_account_id_idx ON fin_category_mappings(provision_account_id);
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.inv.p1608:default:*','ff.inv.p1608','default','*',0,'20261225057000_inv_ageing','2026-12-25','migration','2026-12-25','migration'),
('ff.inv.p1608:environment:development','ff.inv.p1608','environment','development',1,'20261225057000_inv_ageing','2026-12-25','migration','2026-12-25','migration'),
('ff.inv.p1608:environment:test','ff.inv.p1608','environment','test',1,'20261225057000_inv_ageing','2026-12-25','migration','2026-12-25','migration')
ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/inv/ageing','Stores',14,'Stock ageing','inv.ageing.view','folder','ff.inv.p1608',1,28,'2026-12-25','2026-12-25','migration','migration'),
('/inv/value-reductions','Stores',14,'Value reductions','inv.ageing.view','folder','ff.inv.p1608',0,28,'2026-12-25','2026-12-25','migration','migration')
ON CONFLICT DO NOTHING;
