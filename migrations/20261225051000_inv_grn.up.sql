-- Goods received: receipts against an order, material whose order is to come, the quality hold and the vendor record.
-- Money in paise, quantities in thousandths.
ALTER TABLE inv_grns ADD COLUMN received_at TEXT;
ALTER TABLE inv_grns ADD COLUMN reason TEXT;
ALTER TABLE inv_grns ADD COLUMN ordered_by TEXT REFERENCES iam_users(id);
CREATE INDEX IF NOT EXISTS inv_grns_ordered_by_idx ON inv_grns(ordered_by);
ALTER TABLE inv_grns ADD COLUMN supplier_name TEXT;
ALTER TABLE inv_grns ADD COLUMN supplier_phone TEXT;
ALTER TABLE inv_grns ADD COLUMN promised_on TEXT;
ALTER TABLE inv_grns ADD COLUMN checked_by TEXT REFERENCES iam_users(id);
CREATE INDEX IF NOT EXISTS inv_grns_checked_by_idx ON inv_grns(checked_by);
ALTER TABLE inv_grns ADD COLUMN checked_on TEXT;
ALTER TABLE inv_grns ADD COLUMN exception_reason TEXT;
ALTER TABLE inv_grns ADD COLUMN exception_on TEXT;
ALTER TABLE inv_grns ADD COLUMN vendor_ok_by TEXT REFERENCES iam_users(id);
CREATE INDEX IF NOT EXISTS inv_grns_vendor_ok_by_idx ON inv_grns(vendor_ok_by);
ALTER TABLE inv_grns ADD COLUMN use_state TEXT NOT NULL DEFAULT 'OPEN' CHECK(use_state IN ('OPEN','WAITING','STOPPED'));
ALTER TABLE inv_grns ADD COLUMN use_reason TEXT;
ALTER TABLE inv_grns ADD COLUMN settled_on TEXT;
ALTER TABLE inv_grn_lines ADD COLUMN bin_id TEXT REFERENCES inv_bins(id);
CREATE INDEX IF NOT EXISTS inv_grn_lines_bin_id_idx ON inv_grn_lines(bin_id);
ALTER TABLE inv_grn_lines ADD COLUMN weighed_milli INTEGER CHECK(weighed_milli>=0);
ALTER TABLE inv_grn_lines ADD COLUMN used_milli INTEGER NOT NULL DEFAULT 0 CHECK(used_milli>=0);
ALTER TABLE inv_grn_lines ADD COLUMN quality_state TEXT CHECK(quality_state IN ('NO_TEST','HOLD','PASSED','NO_REPORT','FAILED'));
ALTER TABLE inv_grn_lines ADD COLUMN test_report TEXT;
ALTER TABLE inv_grn_lines ADD COLUMN quality_reason TEXT;
ALTER TABLE inv_grn_lines ADD COLUMN quality_by TEXT REFERENCES iam_users(id);
CREATE INDEX IF NOT EXISTS inv_grn_lines_quality_by_idx ON inv_grn_lines(quality_by);
ALTER TABLE inv_grn_lines ADD COLUMN quality_on TEXT;
ALTER TABLE inv_grn_lines ADD COLUMN provisional_rate INTEGER CHECK(provisional_rate>=0);
ALTER TABLE inv_grn_lines ADD COLUMN rate_source TEXT CHECK(rate_source IN ('EXPECTED_ORDER','LAST_ORDER','BUDGET','STORE_AVERAGE','CASH','GIVEN','NONE'));
ALTER TABLE inv_grn_lines ADD COLUMN linked_milli INTEGER NOT NULL DEFAULT 0 CHECK(linked_milli>=0);
ALTER TABLE inv_grn_lines ADD COLUMN returned_milli INTEGER NOT NULL DEFAULT 0 CHECK(returned_milli>=0);
ALTER TABLE inv_grn_lines ADD COLUMN closed_milli INTEGER NOT NULL DEFAULT 0 CHECK(closed_milli>=0);
ALTER TABLE inv_grn_lines ADD COLUMN open_paise INTEGER NOT NULL DEFAULT 0 CHECK(open_paise>=0);
ALTER TABLE inv_lots ADD COLUMN quality_state TEXT CHECK(quality_state IN ('NO_TEST','HOLD','PASSED','NO_REPORT','FAILED'));
ALTER TABLE inv_issues ADD COLUMN quality_state TEXT CHECK(quality_state IN ('NO_TEST','HOLD','PASSED','NO_REPORT','FAILED'));
ALTER TABLE mdm_catalog ADD COLUMN needs_test INTEGER CHECK(needs_test IN (0,1));
ALTER TABLE mdm_item_profiles ADD COLUMN needs_test INTEGER CHECK(needs_test IN (0,1));
ALTER TABLE mdm_item_profiles ADD COLUMN category_code TEXT;
ALTER TABLE proc_order_schedules ADD COLUMN short_milli INTEGER NOT NULL DEFAULT 0 CHECK(short_milli>=0);
CREATE TABLE IF NOT EXISTS inv_quality_hold_rules (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 category_code TEXT,
 hold INTEGER NOT NULL CHECK(hold IN (0,1)),
 reason TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS inv_quality_hold_rules_scope_idx ON inv_quality_hold_rules(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_quality_hold_rules_project_id_idx ON inv_quality_hold_rules(project_id);
CREATE TABLE IF NOT EXISTS inv_grn_new_items (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 grn_id TEXT NOT NULL REFERENCES inv_grns(id),
 position INTEGER NOT NULL DEFAULT 0 CHECK(position>=0),
 name TEXT NOT NULL,
 unit TEXT NOT NULL,
 delivered_milli INTEGER NOT NULL CHECK(delivered_milli>0),
 accepted_milli INTEGER NOT NULL CHECK(accepted_milli>=0),
 facts TEXT NOT NULL DEFAULT '{}',
 line_id TEXT REFERENCES inv_grn_lines(id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS inv_grn_new_items_scope_idx ON inv_grn_new_items(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_grn_new_items_project_id_idx ON inv_grn_new_items(project_id);
CREATE INDEX IF NOT EXISTS inv_grn_new_items_grn_id_idx ON inv_grn_new_items(grn_id);
CREATE INDEX IF NOT EXISTS inv_grn_new_items_line_id_idx ON inv_grn_new_items(line_id);
CREATE TABLE IF NOT EXISTS inv_grn_order_links (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 grn_line_id TEXT NOT NULL REFERENCES inv_grn_lines(id),
 order_id TEXT NOT NULL REFERENCES proc_orders(id),
 order_line_id TEXT REFERENCES proc_order_lines(id),
 schedule_id TEXT REFERENCES proc_order_schedules(id),
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 order_milli INTEGER NOT NULL DEFAULT 0 CHECK(order_milli>=0),
 order_rate INTEGER NOT NULL DEFAULT 0 CHECK(order_rate>=0),
 provisional_rate INTEGER NOT NULL DEFAULT 0 CHECK(provisional_rate>=0),
 provisional_paise INTEGER NOT NULL DEFAULT 0 CHECK(provisional_paise>=0),
 value_paise INTEGER NOT NULL DEFAULT 0 CHECK(value_paise>=0),
 stock_paise INTEGER NOT NULL DEFAULT 0,
 used_paise INTEGER NOT NULL DEFAULT 0,
 state TEXT NOT NULL DEFAULT 'PLANNED' CHECK(state IN ('PLANNED','ACTIVE','REVERSED','DROPPED')),
 event_id TEXT,
 linked_on TEXT,
 reverse_reason TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS inv_grn_order_links_scope_idx ON inv_grn_order_links(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_grn_order_links_project_id_idx ON inv_grn_order_links(project_id);
CREATE INDEX IF NOT EXISTS inv_grn_order_links_grn_line_id_idx ON inv_grn_order_links(grn_line_id);
CREATE INDEX IF NOT EXISTS inv_grn_order_links_order_id_idx ON inv_grn_order_links(order_id);
CREATE INDEX IF NOT EXISTS inv_grn_order_links_order_line_id_idx ON inv_grn_order_links(order_line_id);
CREATE INDEX IF NOT EXISTS inv_grn_order_links_schedule_id_idx ON inv_grn_order_links(schedule_id);
CREATE TABLE IF NOT EXISTS inv_rate_effects (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 grn_line_id TEXT NOT NULL REFERENCES inv_grn_lines(id),
 link_id TEXT REFERENCES inv_grn_order_links(id),
 correction_id TEXT NOT NULL,
 doc_type TEXT NOT NULL,
 doc_id TEXT NOT NULL,
 doc_no TEXT NOT NULL,
 line_id TEXT NOT NULL,
 wbs_code TEXT,
 cost_code TEXT,
 value_paise INTEGER NOT NULL,
 UNIQUE(correction_id,line_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS inv_rate_effects_scope_idx ON inv_rate_effects(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_rate_effects_project_id_idx ON inv_rate_effects(project_id);
CREATE INDEX IF NOT EXISTS inv_rate_effects_grn_line_id_idx ON inv_rate_effects(grn_line_id);
CREATE INDEX IF NOT EXISTS inv_rate_effects_link_id_idx ON inv_rate_effects(link_id);
CREATE TABLE IF NOT EXISTS inv_stock_uses (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 grn_line_id TEXT REFERENCES inv_grn_lines(id),
 lot_id TEXT REFERENCES inv_lots(id),
 doc_type TEXT NOT NULL,
 doc_id TEXT NOT NULL,
 doc_no TEXT NOT NULL,
 line_id TEXT NOT NULL,
 wbs_code TEXT,
 moved_on TEXT NOT NULL,
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS inv_stock_uses_scope_idx ON inv_stock_uses(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_stock_uses_project_id_idx ON inv_stock_uses(project_id);
CREATE INDEX IF NOT EXISTS inv_stock_uses_grn_line_id_idx ON inv_stock_uses(grn_line_id);
CREATE INDEX IF NOT EXISTS inv_stock_uses_lot_id_idx ON inv_stock_uses(lot_id);
CREATE TABLE IF NOT EXISTS inv_grn_closes (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 grn_id TEXT NOT NULL REFERENCES inv_grns(id),
 grn_line_id TEXT NOT NULL REFERENCES inv_grn_lines(id),
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 rate_paise INTEGER NOT NULL CHECK(rate_paise>=0),
 amount_paise INTEGER NOT NULL CHECK(amount_paise>=0),
 reason TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'SUBMITTED',
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS inv_grn_closes_scope_idx ON inv_grn_closes(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_grn_closes_project_id_idx ON inv_grn_closes(project_id);
CREATE INDEX IF NOT EXISTS inv_grn_closes_grn_id_idx ON inv_grn_closes(grn_id);
CREATE INDEX IF NOT EXISTS inv_grn_closes_grn_line_id_idx ON inv_grn_closes(grn_line_id);
CREATE TABLE IF NOT EXISTS inv_grn_returns (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 grn_id TEXT NOT NULL REFERENCES inv_grns(id),
 grn_line_id TEXT NOT NULL REFERENCES inv_grn_lines(id),
 gate_pass_id TEXT NOT NULL REFERENCES inv_gate_passes(id),
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 value_paise INTEGER NOT NULL CHECK(value_paise>=0),
 reason TEXT NOT NULL,
 day TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS inv_grn_returns_scope_idx ON inv_grn_returns(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_grn_returns_project_id_idx ON inv_grn_returns(project_id);
CREATE INDEX IF NOT EXISTS inv_grn_returns_grn_id_idx ON inv_grn_returns(grn_id);
CREATE INDEX IF NOT EXISTS inv_grn_returns_grn_line_id_idx ON inv_grn_returns(grn_line_id);
CREATE INDEX IF NOT EXISTS inv_grn_returns_gate_pass_id_idx ON inv_grn_returns(gate_pass_id);
CREATE TABLE IF NOT EXISTS inv_no_po_reminders (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 grn_id TEXT NOT NULL REFERENCES inv_grns(id),
 user_id TEXT NOT NULL REFERENCES iam_users(id),
 day TEXT NOT NULL,
 first INTEGER NOT NULL DEFAULT 0 CHECK(first IN (0,1)),
 UNIQUE(grn_id,user_id,day),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS inv_no_po_reminders_scope_idx ON inv_no_po_reminders(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_no_po_reminders_project_id_idx ON inv_no_po_reminders(project_id);
CREATE INDEX IF NOT EXISTS inv_no_po_reminders_user_id_idx ON inv_no_po_reminders(user_id);
-- A company holds what needs a test until its report is there. Every change is a new row.
INSERT INTO inv_quality_hold_rules(id,company_id,project_id,category_code,hold,reason,created_at,created_by,updated_at,updated_by)
 SELECT 'default-hold:'||id,id,NULL,NULL,1,'Company standard','2026-12-25','migration','2026-12-25','migration' FROM core_companies WHERE deleted_at IS NULL ON CONFLICT DO NOTHING;
INSERT INTO core_photo_purposes(id,code,label,created_at,created_by,updated_at,updated_by) VALUES
('CHALLAN','CHALLAN','Vendor challan','2026-12-25','migration','2026-12-25','migration'),
('MATERIAL','MATERIAL','Material received','2026-12-25','migration','2026-12-25','migration'),
('WEIGHBRIDGE','WEIGHBRIDGE','Weighbridge slip','2026-12-25','migration','2026-12-25','migration')
ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/inv/grn','Stores',14,'Goods received','inv.grn.view','folder','ff.inv.p1602',1,22,'2026-12-25','2026-12-25','migration','migration'),
('/inv/settings/quality-hold','Stores',14,'Hold until test report','inv.grn.view','folder','ff.inv.p1602',1,41,'2026-12-25','2026-12-25','migration','migration')
ON CONFLICT DO NOTHING;
