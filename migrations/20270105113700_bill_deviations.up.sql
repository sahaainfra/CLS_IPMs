-- ERP-137. What the client asks for, extra items from their rate analysis to the client's
-- decision, and the quantities past the deviation limit of the contract.
ALTER TABLE bill_client_instructions ADD COLUMN given_level TEXT;
ALTER TABLE bill_client_instructions ADD COLUMN drawing_id TEXT REFERENCES engg_drawings(id);
-- The items of the BOQ and the WBS codes that it touches.
ALTER TABLE bill_client_instructions ADD COLUMN touches_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(touches_json));
CREATE INDEX IF NOT EXISTS bill_client_instructions_drawing_id_idx ON bill_client_instructions(drawing_id);
-- The rate stands on a released analysis of Step 9; a substituted item names the item it
-- takes the place of. Our own yes, the day at the client and the client's answer.
ALTER TABLE bill_extra_items ADD COLUMN analysis_id TEXT REFERENCES est_documents(id);
ALTER TABLE bill_extra_items ADD COLUMN replaces_line_id TEXT REFERENCES proj_boq_lines(id);
ALTER TABLE bill_extra_items ADD COLUMN part_id TEXT REFERENCES proj_payment_parts(id);
ALTER TABLE bill_extra_items ADD COLUMN approved_at TEXT;
ALTER TABLE bill_extra_items ADD COLUMN sent_back TEXT;
ALTER TABLE bill_extra_items ADD COLUMN sent_ref TEXT;
ALTER TABLE bill_extra_items ADD COLUMN approved_milli INTEGER CHECK(approved_milli>0);
ALTER TABLE bill_extra_items ADD COLUMN approved_paise INTEGER CHECK(approved_paise>0);
ALTER TABLE bill_extra_items ADD COLUMN answer_json TEXT CHECK(answer_json IS NULL OR json_valid(answer_json));
ALTER TABLE bill_extra_items ADD COLUMN answer_state TEXT CHECK(answer_state IN ('SUBMITTED','RETURNED','WITHDRAWN','APPROVED'));
-- The line of a subcontractor's order that does this work.
ALTER TABLE bill_extra_items ADD COLUMN work_order_item_id TEXT REFERENCES ctr_work_order_items(id);
CREATE INDEX IF NOT EXISTS bill_extra_items_analysis_id_idx ON bill_extra_items(analysis_id);
CREATE INDEX IF NOT EXISTS bill_extra_items_replaces_line_id_idx ON bill_extra_items(replaces_line_id);
CREATE INDEX IF NOT EXISTS bill_extra_items_part_id_idx ON bill_extra_items(part_id);
CREATE UNIQUE INDEX IF NOT EXISTS bill_extra_items_work_key ON bill_extra_items(work_order_item_id) WHERE work_order_item_id IS NOT NULL AND deleted_at IS NULL;
ALTER TABLE bill_deviation_statements ADD COLUMN approved_at TEXT;
ALTER TABLE bill_deviation_statements ADD COLUMN sent_back TEXT;
ALTER TABLE bill_deviation_statements ADD COLUMN sent_ref TEXT;
-- The rate of the clause for the quantity past the limit, as the client accepted it, and
-- how much of it the client accepts.
ALTER TABLE bill_deviation_statements ADD COLUMN beyond_rate_paise INTEGER CHECK(beyond_rate_paise>0);
ALTER TABLE bill_deviation_statements ADD COLUMN accepted_milli INTEGER CHECK(accepted_milli>=0);
ALTER TABLE bill_deviation_statements ADD COLUMN answer_json TEXT CHECK(answer_json IS NULL OR json_valid(answer_json));
ALTER TABLE bill_deviation_statements ADD COLUMN answer_state TEXT CHECK(answer_state IN ('SUBMITTED','RETURNED','WITHDRAWN','APPROVED'));
-- The quantity that is still to come, item by item: the only quantity that a person types.
-- An item that is not in the BOQ of the ERP yet keeps its contract quantity and what was
-- done before the ERP as its paper book has them.
CREATE TABLE IF NOT EXISTS bill_qty_forecasts (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 contract_id TEXT NOT NULL REFERENCES proj_contracts(id),
 boq_line_id TEXT REFERENCES proj_boq_lines(id),
 item_code TEXT NOT NULL,
 description TEXT NOT NULL,
 unit TEXT NOT NULL,
 contract_milli INTEGER CHECK(contract_milli>0),
 earlier_milli INTEGER NOT NULL DEFAULT 0 CHECK(earlier_milli>=0),
 forecast_milli INTEGER CHECK(forecast_milli>=0),
 forecast_on TEXT,
 note TEXT,
 source TEXT NOT NULL DEFAULT 'ERP' CHECK(source IN ('ERP','EARLIER')),
 CHECK((boq_line_id IS NULL)=(contract_milli IS NOT NULL)),
 CHECK((forecast_milli IS NULL)=(forecast_on IS NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bill_qty_forecasts_scope_idx ON bill_qty_forecasts(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_qty_forecasts_project_id_idx ON bill_qty_forecasts(project_id);
CREATE INDEX IF NOT EXISTS bill_qty_forecasts_contract_id_idx ON bill_qty_forecasts(contract_id);
CREATE INDEX IF NOT EXISTS bill_qty_forecasts_boq_line_id_idx ON bill_qty_forecasts(boq_line_id);
CREATE UNIQUE INDEX IF NOT EXISTS bill_qty_forecasts_item_key ON bill_qty_forecasts(contract_id,coalesce(boq_line_id,item_code)) WHERE deleted_at IS NULL;
-- An item that came to 80 % or to 100 % of its limit, once for each.
CREATE TABLE IF NOT EXISTS bill_deviation_alerts (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 contract_id TEXT NOT NULL REFERENCES proj_contracts(id),
 item_key TEXT NOT NULL,
 item_code TEXT NOT NULL,
 level_bp INTEGER NOT NULL CHECK(level_bp IN (8000,10000)),
 used_bp INTEGER NOT NULL,
 alerted_on TEXT NOT NULL,
 UNIQUE(contract_id,item_key,level_bp),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bill_deviation_alerts_scope_idx ON bill_deviation_alerts(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_deviation_alerts_project_id_idx ON bill_deviation_alerts(project_id);
-- A line of a bill with a rule of its own: past the limit, on account, or the balance of it.
ALTER TABLE bill_client_bill_items ADD COLUMN rate_rule TEXT CHECK(rate_rule IN ('BEYOND','ON_ACCOUNT','BALANCE'));
-- One measurement can go over the limit. What lies beyond it stands in a line of its own.
ALTER TABLE bill_mb_entries ADD COLUMN beyond_milli INTEGER CHECK(beyond_milli>0 AND beyond_milli<quantity_milli);
ALTER TABLE bill_mb_entries ADD COLUMN beyond_item_id TEXT REFERENCES bill_client_bill_items(id);
CREATE INDEX IF NOT EXISTS bill_mb_entries_beyond_item_id_idx ON bill_mb_entries(beyond_item_id);
-- Our paper to the client, and the client's answer to it.
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('BILL_VARIATION:1','BILL_VARIATION',1,'[{"code":"BILLMGR","role":"BILLMGR","label":"Billing and Commercial Manager"},{"code":"PM","role":"PM","label":"Project Manager"}]',1,'2027-01-04','migration','2027-01-04','migration'),
('BILL_VARIATION_ANSWER:1','BILL_VARIATION_ANSWER',1,'[{"code":"BILLMGR","role":"BILLMGR","label":"Billing and Commercial Manager"},{"code":"PM","role":"PM","label":"Project Manager"},{"code":"PD","role":"PD","label":"Project Director","when":{"field":"scope","equals":true},"reason":"The contract does not change"}]',1,'2027-01-04','migration','2027-01-04','migration') ON CONFLICT(id) DO UPDATE SET active=1;
-- The page of deviations is in the menu, and the instructions, which the site records too.
-- The extra items are opened from there.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/bill/extra-items','Client billing',10,'Extra items','bill.home.view','erp.group.commercial','ff.bill.p2217',0,38,'2027-01-04','2027-01-04','migration','migration'),
('/bill/instructions','Client billing',10,'Client instructions','bill.mb.view','erp.group.commercial','ff.bill.p2217',1,38,'2027-01-04','2027-01-04','migration','migration') ON CONFLICT DO NOTHING;
