-- Shuttering, own and rented kept apart: the material master, places, pour area
-- components, formwork sets, movements and the count by place and state.
CREATE TABLE IF NOT EXISTS shut_items (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL,
 name TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('PLATE','PROP','SPAN','U_JACK','BASE_JACK','H_FRAME','CUP_VERTICAL','CUP_LEDGER','COLUMN_BOX','SLAB_PANEL','OTHER')),
 unit TEXT NOT NULL CHECK(unit IN ('NOS','M2')),
 area_milli INTEGER CHECK(area_milli>0),
 ownership TEXT NOT NULL CHECK(ownership IN ('OWN','RENTED')),
 cost_paise INTEGER CHECK(cost_paise>=0),
 bought_on TEXT,
 life_uses INTEGER CHECK(life_uses>0),
 asset_no TEXT,
 hire_project TEXT,
 vendor_id TEXT REFERENCES mdm_catalog(id),
 order_id TEXT REFERENCES proc_orders(id),
 agreement_no TEXT,
 rate_paise INTEGER CHECK(rate_paise>0),
 rate_basis TEXT CHECK(rate_basis IN ('DAY','MONTH')),
 minimum_days INTEGER CHECK(minimum_days>=0),
 damage_paise INTEGER CHECK(damage_paise>=0),
 loss_paise INTEGER CHECK(loss_paise>=0),
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','CLOSED')),
 note TEXT,
 UNIQUE(company_id,code),
 CHECK(ownership='RENTED' OR (hire_project IS NULL AND vendor_id IS NULL AND order_id IS NULL AND agreement_no IS NULL AND rate_paise IS NULL AND rate_basis IS NULL AND minimum_days IS NULL AND damage_paise IS NULL AND loss_paise IS NULL)),
 CHECK(ownership='OWN' OR (hire_project IS NOT NULL AND vendor_id IS NOT NULL AND (order_id IS NOT NULL OR agreement_no IS NOT NULL) AND rate_paise IS NOT NULL AND rate_basis IS NOT NULL AND cost_paise IS NULL AND bought_on IS NULL AND life_uses IS NULL AND asset_no IS NULL)),
 FOREIGN KEY(company_id,hire_project) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS shut_places (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 project_id TEXT NOT NULL,
 code TEXT NOT NULL,
 name TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('YARD','SITE','AREA')),
 site_id TEXT REFERENCES proj_sites(id),
 store_id TEXT REFERENCES inv_stores(id),
 wbs_code TEXT,
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','CLOSED')),
 UNIQUE(company_id,project_id,code),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS shut_components (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 project_id TEXT NOT NULL,
 place_id TEXT NOT NULL REFERENCES shut_places(id),
 wbs_code TEXT NOT NULL,
 code TEXT NOT NULL,
 name TEXT NOT NULL,
 revision_id TEXT REFERENCES engg_drawing_revisions(id),
 element_key TEXT,
 UNIQUE(company_id,project_id,wbs_code,code),
 UNIQUE(company_id,project_id,element_key),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS shut_sets (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 project_id TEXT NOT NULL,
 code TEXT NOT NULL,
 name TEXT NOT NULL,
 purpose TEXT,
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','CLOSED')),
 UNIQUE(company_id,project_id,code),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS shut_set_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 project_id TEXT NOT NULL,
 set_id TEXT NOT NULL REFERENCES shut_sets(id),
 item_id TEXT NOT NULL REFERENCES shut_items(id),
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS shut_moves (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 project_id TEXT NOT NULL,
 to_project_id TEXT,
 reference TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('RECEIVE','ISSUE','DESHUTTER','SHIFT','TRANSFER','REPAIR','REPAIRED','LOSS','RETURN')),
 day TEXT NOT NULL,
 from_place_id TEXT REFERENCES shut_places(id),
 to_place_id TEXT REFERENCES shut_places(id),
 set_id TEXT REFERENCES shut_sets(id),
 partner_id TEXT REFERENCES mdm_catalog(id),
 source TEXT CHECK(source IN ('STORES','OPENING','HIRE')),
 store_id TEXT REFERENCES inv_stores(id),
 responsible_user_id TEXT REFERENCES iam_users(id),
 responsible_partner_id TEXT REFERENCES mdm_catalog(id),
 parent_id TEXT REFERENCES shut_moves(id),
 challan_no TEXT,
 vehicle_no TEXT,
 eway_no TEXT,
 reason TEXT,
 amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 dispatched_on TEXT, dispatched_by TEXT REFERENCES iam_users(id),
 received_on TEXT, received_by TEXT REFERENCES iam_users(id),
 state TEXT NOT NULL DEFAULT 'POSTED' CHECK(state IN ('POSTED','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED','DISPATCHED','RECEIVED')),
 UNIQUE(company_id,reference),
 CHECK(kind<>'TRANSFER' OR (to_project_id IS NOT NULL AND to_project_id<>project_id)),
 CHECK(responsible_user_id IS NULL OR responsible_partner_id IS NULL),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 FOREIGN KEY(company_id,to_project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS shut_move_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 project_id TEXT NOT NULL,
 move_id TEXT NOT NULL REFERENCES shut_moves(id),
 position INTEGER NOT NULL,
 item_id TEXT NOT NULL REFERENCES shut_items(id),
 component_id TEXT REFERENCES shut_components(id),
 stock_item_id TEXT REFERENCES mdm_items(id),
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 from_state TEXT CHECK(from_state IN ('IN_USE','READY','REPAIR','CHECK','SCRAP','TRANSIT')),
 outcome TEXT CHECK(outcome IN ('READY','REPAIR','SCRAP','LOST')),
 received_milli INTEGER NOT NULL DEFAULT 0 CHECK(received_milli>=0 AND received_milli<=quantity_milli),
 uses_milli INTEGER NOT NULL DEFAULT 0 CHECK(uses_milli>=0),
 rate_paise INTEGER CHECK(rate_paise>=0),
 value_paise INTEGER CHECK(value_paise>=0),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS shut_stock (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 project_id TEXT NOT NULL,
 item_id TEXT NOT NULL REFERENCES shut_items(id),
 place_id TEXT NOT NULL REFERENCES shut_places(id),
 component_id TEXT REFERENCES shut_components(id),
 state TEXT NOT NULL CHECK(state IN ('IN_USE','READY','REPAIR','CHECK','SCRAP','TRANSIT')),
 since_on TEXT NOT NULL,
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>=0),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS shut_entries (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 project_id TEXT NOT NULL,
 move_id TEXT NOT NULL REFERENCES shut_moves(id),
 line_id TEXT NOT NULL REFERENCES shut_move_lines(id),
 day TEXT NOT NULL,
 item_id TEXT NOT NULL REFERENCES shut_items(id),
 place_id TEXT NOT NULL REFERENCES shut_places(id),
 component_id TEXT REFERENCES shut_components(id),
 state TEXT NOT NULL CHECK(state IN ('IN_USE','READY','REPAIR','CHECK','SCRAP','TRANSIT')),
 since_on TEXT NOT NULL,
 in_milli INTEGER NOT NULL DEFAULT 0 CHECK(in_milli>=0),
 out_milli INTEGER NOT NULL DEFAULT 0 CHECK(out_milli>=0),
 CHECK((in_milli=0)<>(out_milli=0)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS shut_options (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 project_id TEXT,
 key TEXT NOT NULL,
 value INTEGER NOT NULL CHECK(value IN (0,1)),
 reason TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS shut_items_ownership ON shut_items(company_id,ownership,name);
CREATE INDEX IF NOT EXISTS shut_items_vendor ON shut_items(vendor_id);
CREATE INDEX IF NOT EXISTS shut_items_order ON shut_items(order_id);
CREATE INDEX IF NOT EXISTS shut_items_hire_project ON shut_items(hire_project);
CREATE INDEX IF NOT EXISTS shut_places_project ON shut_places(project_id,kind);
CREATE INDEX IF NOT EXISTS shut_places_site ON shut_places(site_id);
CREATE INDEX IF NOT EXISTS shut_places_store ON shut_places(store_id);
CREATE INDEX IF NOT EXISTS shut_components_project ON shut_components(project_id);
CREATE INDEX IF NOT EXISTS shut_components_place ON shut_components(place_id);
CREATE INDEX IF NOT EXISTS shut_components_revision ON shut_components(revision_id);
CREATE INDEX IF NOT EXISTS shut_sets_project ON shut_sets(project_id);
CREATE INDEX IF NOT EXISTS shut_set_lines_project ON shut_set_lines(project_id);
CREATE INDEX IF NOT EXISTS shut_set_lines_company ON shut_set_lines(company_id);
CREATE INDEX IF NOT EXISTS shut_set_lines_item ON shut_set_lines(item_id);
CREATE UNIQUE INDEX IF NOT EXISTS shut_set_lines_once ON shut_set_lines(set_id,item_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS shut_moves_day ON shut_moves(project_id,day);
CREATE INDEX IF NOT EXISTS shut_moves_to_project ON shut_moves(to_project_id);
CREATE INDEX IF NOT EXISTS shut_moves_from_place ON shut_moves(from_place_id);
CREATE INDEX IF NOT EXISTS shut_moves_to_place ON shut_moves(to_place_id);
CREATE INDEX IF NOT EXISTS shut_moves_set ON shut_moves(set_id);
CREATE INDEX IF NOT EXISTS shut_moves_partner ON shut_moves(partner_id);
CREATE INDEX IF NOT EXISTS shut_moves_store ON shut_moves(store_id);
CREATE INDEX IF NOT EXISTS shut_moves_responsible_user ON shut_moves(responsible_user_id);
CREATE INDEX IF NOT EXISTS shut_moves_responsible_partner ON shut_moves(responsible_partner_id);
CREATE INDEX IF NOT EXISTS shut_moves_parent ON shut_moves(parent_id);
CREATE INDEX IF NOT EXISTS shut_moves_dispatched_by ON shut_moves(dispatched_by);
CREATE INDEX IF NOT EXISTS shut_moves_received_by ON shut_moves(received_by);
CREATE INDEX IF NOT EXISTS shut_move_lines_project ON shut_move_lines(project_id);
CREATE INDEX IF NOT EXISTS shut_move_lines_company ON shut_move_lines(company_id);
CREATE INDEX IF NOT EXISTS shut_move_lines_move ON shut_move_lines(move_id,position);
CREATE INDEX IF NOT EXISTS shut_move_lines_item ON shut_move_lines(item_id);
CREATE INDEX IF NOT EXISTS shut_move_lines_component ON shut_move_lines(component_id);
CREATE INDEX IF NOT EXISTS shut_move_lines_stock_item ON shut_move_lines(stock_item_id);
CREATE INDEX IF NOT EXISTS shut_stock_project ON shut_stock(project_id,state);
CREATE INDEX IF NOT EXISTS shut_stock_place ON shut_stock(place_id);
CREATE INDEX IF NOT EXISTS shut_stock_component ON shut_stock(component_id);
CREATE INDEX IF NOT EXISTS shut_stock_item ON shut_stock(item_id);
CREATE UNIQUE INDEX IF NOT EXISTS shut_stock_once ON shut_stock(company_id,project_id,item_id,place_id,coalesce(component_id,''),state,since_on);
CREATE INDEX IF NOT EXISTS shut_entries_project ON shut_entries(project_id,day);
CREATE INDEX IF NOT EXISTS shut_entries_company ON shut_entries(company_id);
CREATE INDEX IF NOT EXISTS shut_entries_move ON shut_entries(move_id);
CREATE INDEX IF NOT EXISTS shut_entries_line ON shut_entries(line_id);
CREATE INDEX IF NOT EXISTS shut_entries_item ON shut_entries(item_id,project_id,day);
CREATE INDEX IF NOT EXISTS shut_entries_place ON shut_entries(place_id);
CREATE INDEX IF NOT EXISTS shut_entries_component ON shut_entries(component_id);
CREATE INDEX IF NOT EXISTS shut_options_project ON shut_options(project_id);
CREATE UNIQUE INDEX IF NOT EXISTS shut_options_once ON shut_options(company_id,key,coalesce(project_id,'')) WHERE deleted_at IS NULL;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.shut.p0519:default:*','ff.shut.p0519','default','*',0,'20261231138900_shut_stock','2026-12-31','migration','2026-12-31','migration'),
('ff.shut.p0519:environment:development','ff.shut.p0519','environment','development',1,'20261231138900_shut_stock','2026-12-31','migration','2026-12-31','migration'),
('ff.shut.p0519:environment:test','ff.shut.p0519','environment','test',1,'20261231138900_shut_stock','2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_photo_purposes(id,code,label,created_at,created_by,updated_at,updated_by) VALUES
('SHUT_PIECES','SHUT_PIECES','Shuttering pieces','2026-12-31','migration','2026-12-31','migration'),
('SHUT_DAMAGE','SHUT_DAMAGE','Shuttering damage','2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
-- Who approves which paper: the steps of the same papers of Stores, provisional
-- until the company sets its approval matrix.
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('SHUT_TRANSFER:1','SHUT_TRANSFER',1,'[{"code":"PMFROM","role":"PM","label":"Project Manager, sending"},{"code":"PMTO","role":"PM","label":"Project Manager, receiving"},{"code":"FIN","role":"ACCMGR","label":"Finance"},{"code":"PD","role":"PD","label":"Project Director","when":{"field":"amount","min":50000000},"reason":"Below ₹5 lakh"}]',1,'2026-12-31','migration','2026-12-31','migration'),
('SHUT_LOSS:1','SHUT_LOSS',1,'[{"code":"PM","role":"PM","label":"Project Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance"},{"code":"PD","role":"PD","label":"Project Director","when":{"field":"amount","min":10000000},"reason":"Below ₹1 lakh"},{"code":"DIR","role":"DIR","label":"Director","when":{"field":"amount","min":100000000},"reason":"Below ₹10 lakh"}]',1,'2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,created_by,updated_at,updated_by) VALUES
('/shut/home','Stores',14,'Shuttering','shut.view','folder','ff.shut.p0519',1,33,'2026-12-31','migration','2026-12-31','migration'),
('/shut/stock','Stores',14,'Shuttering register','shut.view','folder','ff.shut.p0519',1,34,'2026-12-31','migration','2026-12-31','migration'),
('/shut/moves','Stores',14,'Shuttering movements','shut.view','folder','ff.shut.p0519',1,35,'2026-12-31','migration','2026-12-31','migration'),
('/shut/sets','Stores',14,'Formwork sets','shut.view','folder','ff.shut.p0519',1,36,'2026-12-31','migration','2026-12-31','migration'),
('/shut/settings','Stores',14,'Shuttering settings','shut.view','settings','ff.shut.p0519',1,37,'2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
