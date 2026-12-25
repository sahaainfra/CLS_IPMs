-- Stores: the stores, the stock and its item card, and every stores document.
-- Money in paise, quantities in thousandths. Only the posting service writes inv_stock and inv_stock_moves.
CREATE TABLE IF NOT EXISTS inv_stores (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL,
 name TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('MAIN','SITE','FUEL','YARD')),
 site_store_id TEXT REFERENCES proj_stores(id),
 storekeeper_id TEXT REFERENCES iam_users(id),
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','CLOSED')),
 UNIQUE(company_id,code),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS inv_bins (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 store_id TEXT NOT NULL REFERENCES inv_stores(id),
 code TEXT NOT NULL,
 name TEXT NOT NULL,
 UNIQUE(store_id,code),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS inv_stock (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 store_id TEXT NOT NULL REFERENCES inv_stores(id),
 item_id TEXT NOT NULL REFERENCES mdm_items(id),
 quantity_milli INTEGER NOT NULL DEFAULT 0 CHECK(quantity_milli>=0),
 value_paise INTEGER NOT NULL DEFAULT 0 CHECK(value_paise>=0),
 UNIQUE(store_id,item_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS inv_stock_moves (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 store_id TEXT NOT NULL REFERENCES inv_stores(id),
 item_id TEXT NOT NULL REFERENCES mdm_items(id),
 seq INTEGER NOT NULL CHECK(seq>0),
 moved_on TEXT NOT NULL,
 doc_type TEXT NOT NULL,
 doc_id TEXT NOT NULL,
 doc_no TEXT NOT NULL,
 line_id TEXT NOT NULL,
 in_milli INTEGER NOT NULL DEFAULT 0 CHECK(in_milli>=0),
 out_milli INTEGER NOT NULL DEFAULT 0 CHECK(out_milli>=0),
 rate_paise INTEGER NOT NULL DEFAULT 0 CHECK(rate_paise>=0),
 value_paise INTEGER NOT NULL DEFAULT 0,
 balance_milli INTEGER NOT NULL DEFAULT 0 CHECK(balance_milli>=0),
 balance_paise INTEGER NOT NULL DEFAULT 0 CHECK(balance_paise>=0),
 average_paise INTEGER NOT NULL DEFAULT 0 CHECK(average_paise>=0),
 wbs_code TEXT,
 budget_line_id TEXT REFERENCES bud_lines(id),
 cost_code TEXT,
 UNIQUE(store_id,item_id,seq),
 UNIQUE(company_id,store_id,doc_type,line_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS inv_opening_stock (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 as_of TEXT NOT NULL,
 amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 state TEXT NOT NULL DEFAULT 'DRAFT',
 posted_on TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS inv_opening_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 opening_id TEXT NOT NULL REFERENCES inv_opening_stock(id),
 position INTEGER NOT NULL DEFAULT 0 CHECK(position>=0),
 store_id TEXT NOT NULL REFERENCES inv_stores(id),
 bin_id TEXT REFERENCES inv_bins(id),
 item_id TEXT NOT NULL REFERENCES mdm_items(id),
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 unit TEXT NOT NULL,
 rate_paise INTEGER NOT NULL CHECK(rate_paise>0),
 value_paise INTEGER NOT NULL DEFAULT 0 CHECK(value_paise>=0),
 reduction_paise INTEGER NOT NULL DEFAULT 0 CHECK(reduction_paise>=0),
 last_moved_on TEXT,
 made_on TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS inv_lots (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 store_id TEXT NOT NULL REFERENCES inv_stores(id),
 item_id TEXT NOT NULL REFERENCES mdm_items(id),
 made_on TEXT NOT NULL,
 source_type TEXT NOT NULL,
 source_id TEXT NOT NULL,
 received_milli INTEGER NOT NULL CHECK(received_milli>0),
 quantity_milli INTEGER NOT NULL DEFAULT 0 CHECK(quantity_milli>=0),
 UNIQUE(source_type,source_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS inv_grns (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 store_id TEXT NOT NULL REFERENCES inv_stores(id),
 kind TEXT NOT NULL DEFAULT 'ORDER',
 order_id TEXT REFERENCES proc_orders(id),
 vendor_id TEXT REFERENCES mdm_catalog(id),
 challan_no TEXT,
 challan_on TEXT,
 vehicle_no TEXT,
 received_on TEXT NOT NULL,
 amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 state TEXT NOT NULL DEFAULT 'DRAFT',
 posted_on TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS inv_grn_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 grn_id TEXT NOT NULL REFERENCES inv_grns(id),
 position INTEGER NOT NULL DEFAULT 0 CHECK(position>=0),
 order_line_id TEXT REFERENCES proc_order_lines(id),
 schedule_id TEXT REFERENCES proc_order_schedules(id),
 item_id TEXT NOT NULL REFERENCES mdm_items(id),
 unit TEXT NOT NULL,
 delivered_milli INTEGER NOT NULL DEFAULT 0 CHECK(delivered_milli>=0),
 accepted_milli INTEGER NOT NULL DEFAULT 0 CHECK(accepted_milli>=0),
 rejected_milli INTEGER NOT NULL DEFAULT 0 CHECK(rejected_milli>=0),
 reject_reason TEXT,
 short_milli INTEGER NOT NULL DEFAULT 0 CHECK(short_milli>=0),
 on_hold INTEGER NOT NULL DEFAULT 0 CHECK(on_hold IN (0,1)),
 made_on TEXT,
 rate_paise INTEGER NOT NULL DEFAULT 0 CHECK(rate_paise>=0),
 value_paise INTEGER NOT NULL DEFAULT 0 CHECK(value_paise>=0),
 wbs_code TEXT,
 budget_line_id TEXT REFERENCES bud_lines(id),
 cost_code TEXT,
 event_id TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS inv_requisitions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 store_id TEXT NOT NULL REFERENCES inv_stores(id),
 raised_by TEXT NOT NULL REFERENCES iam_users(id),
 need_by TEXT NOT NULL,
 purpose TEXT NOT NULL,
 amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 state TEXT NOT NULL DEFAULT 'DRAFT',
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS inv_requisition_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 requisition_id TEXT NOT NULL REFERENCES inv_requisitions(id),
 position INTEGER NOT NULL DEFAULT 0 CHECK(position>=0),
 wbs_code TEXT NOT NULL,
 budget_line_id TEXT REFERENCES bud_lines(id),
 cost_code TEXT,
 item_id TEXT NOT NULL REFERENCES mdm_items(id),
 unit TEXT NOT NULL,
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 allocated_milli INTEGER NOT NULL DEFAULT 0 CHECK(allocated_milli>=0),
 issued_milli INTEGER NOT NULL DEFAULT 0 CHECK(issued_milli>=0),
 gate_result TEXT,
 gate_words TEXT,
 CHECK(issued_milli<=quantity_milli),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS inv_reservations (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 store_id TEXT NOT NULL REFERENCES inv_stores(id),
 item_id TEXT NOT NULL REFERENCES mdm_items(id),
 requisition_line_id TEXT NOT NULL REFERENCES inv_requisition_lines(id),
 quantity_milli INTEGER NOT NULL DEFAULT 0 CHECK(quantity_milli>=0),
 UNIQUE(requisition_line_id,store_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS inv_issue_slips (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 store_id TEXT NOT NULL REFERENCES inv_stores(id),
 kind TEXT NOT NULL CHECK(kind IN ('WBS','PLANT','MACHINE','SUBCON')),
 day TEXT NOT NULL,
 issued_to TEXT REFERENCES iam_users(id),
 plant_id TEXT REFERENCES rmc_plants(id),
 machine_id TEXT REFERENCES plant_machines(id),
 subcontractor_id TEXT REFERENCES mdm_catalog(id),
 amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 state TEXT NOT NULL DEFAULT 'DRAFT',
 posted_on TEXT,
 acknowledged_by TEXT REFERENCES iam_users(id),
 acknowledged_at TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS inv_returns (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 store_id TEXT NOT NULL REFERENCES inv_stores(id),
 slip_id TEXT NOT NULL REFERENCES inv_issue_slips(id),
 day TEXT NOT NULL,
 amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 state TEXT NOT NULL DEFAULT 'DRAFT',
 posted_on TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS inv_return_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 return_id TEXT NOT NULL REFERENCES inv_returns(id),
 position INTEGER NOT NULL DEFAULT 0 CHECK(position>=0),
 issue_line_id TEXT NOT NULL REFERENCES inv_issues(id),
 item_id TEXT NOT NULL REFERENCES mdm_items(id),
 unit TEXT NOT NULL,
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 condition TEXT NOT NULL DEFAULT 'GOOD',
 rate_paise INTEGER NOT NULL DEFAULT 0 CHECK(rate_paise>=0),
 value_paise INTEGER NOT NULL DEFAULT 0 CHECK(value_paise>=0),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS inv_transfers (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 from_store_id TEXT NOT NULL REFERENCES inv_stores(id),
 to_store_id TEXT NOT NULL REFERENCES inv_stores(id),
 to_project_id TEXT NOT NULL,
 need_by TEXT,
 reason TEXT,
 amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 state TEXT NOT NULL DEFAULT 'DRAFT',
 dispatched_on TEXT,
 received_on TEXT,
 UNIQUE(company_id,reference),
 CHECK(from_store_id<>to_store_id),
 FOREIGN KEY(company_id,to_project_id) REFERENCES proj_projects(company_id,code),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS inv_transfer_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 transfer_id TEXT NOT NULL REFERENCES inv_transfers(id),
 position INTEGER NOT NULL DEFAULT 0 CHECK(position>=0),
 item_id TEXT NOT NULL REFERENCES mdm_items(id),
 to_item_id TEXT REFERENCES mdm_items(id),
 unit TEXT NOT NULL,
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 dispatched_milli INTEGER NOT NULL DEFAULT 0 CHECK(dispatched_milli>=0),
 received_milli INTEGER NOT NULL DEFAULT 0 CHECK(received_milli>=0),
 damaged_milli INTEGER NOT NULL DEFAULT 0 CHECK(damaged_milli>=0),
 rate_paise INTEGER NOT NULL DEFAULT 0 CHECK(rate_paise>=0),
 value_paise INTEGER NOT NULL DEFAULT 0 CHECK(value_paise>=0),
 made_on TEXT,
 wbs_code TEXT,
 budget_line_id TEXT REFERENCES bud_lines(id),
 cost_code TEXT,
 to_wbs_code TEXT,
 to_budget_line_id TEXT REFERENCES bud_lines(id),
 to_cost_code TEXT,
 CHECK(received_milli+damaged_milli<=dispatched_milli),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS inv_counts (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 store_id TEXT NOT NULL REFERENCES inv_stores(id),
 counted_at TEXT NOT NULL,
 second_counter_id TEXT REFERENCES iam_users(id),
 state TEXT NOT NULL DEFAULT 'DRAFT',
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS inv_count_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 count_id TEXT NOT NULL REFERENCES inv_counts(id),
 position INTEGER NOT NULL DEFAULT 0 CHECK(position>=0),
 item_id TEXT NOT NULL REFERENCES mdm_items(id),
 unit TEXT NOT NULL,
 book_milli INTEGER NOT NULL DEFAULT 0 CHECK(book_milli>=0),
 counted_milli INTEGER CHECK(counted_milli>=0),
 second_milli INTEGER CHECK(second_milli>=0),
 difference_milli INTEGER NOT NULL DEFAULT 0,
 reason TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS inv_adjustments (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 store_id TEXT NOT NULL REFERENCES inv_stores(id),
 count_id TEXT REFERENCES inv_counts(id),
 kind TEXT NOT NULL DEFAULT 'COUNT',
 reason TEXT NOT NULL,
 amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 state TEXT NOT NULL DEFAULT 'DRAFT',
 posted_on TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS inv_adjustment_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 adjustment_id TEXT NOT NULL REFERENCES inv_adjustments(id),
 position INTEGER NOT NULL DEFAULT 0 CHECK(position>=0),
 count_line_id TEXT REFERENCES inv_count_lines(id),
 item_id TEXT NOT NULL REFERENCES mdm_items(id),
 unit TEXT NOT NULL,
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli<>0),
 rate_paise INTEGER NOT NULL DEFAULT 0 CHECK(rate_paise>=0),
 value_paise INTEGER NOT NULL DEFAULT 0,
 wbs_code TEXT,
 budget_line_id TEXT REFERENCES bud_lines(id),
 cost_code TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS inv_reorder_levels (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 store_id TEXT NOT NULL REFERENCES inv_stores(id),
 item_id TEXT NOT NULL REFERENCES mdm_items(id),
 minimum_milli INTEGER NOT NULL DEFAULT 0 CHECK(minimum_milli>=0),
 reorder_milli INTEGER CHECK(reorder_milli>=0),
 lead_days INTEGER CHECK(lead_days BETWEEN 0 AND 730),
 state TEXT NOT NULL DEFAULT 'DRAFT',
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS inv_gate_passes (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 store_id TEXT NOT NULL REFERENCES inv_stores(id),
 party TEXT NOT NULL,
 purpose TEXT NOT NULL,
 returnable INTEGER NOT NULL CHECK(returnable IN (0,1)),
 due_on TEXT,
 vehicle_no TEXT,
 amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 state TEXT NOT NULL DEFAULT 'DRAFT',
 out_at TEXT,
 back_at TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS inv_gate_pass_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 gate_pass_id TEXT NOT NULL REFERENCES inv_gate_passes(id),
 position INTEGER NOT NULL DEFAULT 0 CHECK(position>=0),
 item_id TEXT REFERENCES mdm_items(id),
 description TEXT NOT NULL,
 unit TEXT NOT NULL,
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 returned_milli INTEGER NOT NULL DEFAULT 0 CHECK(returned_milli>=0),
 value_paise INTEGER NOT NULL DEFAULT 0 CHECK(value_paise>=0),
 CHECK(returned_milli<=quantity_milli),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS inv_stores_company_id_project_id_idx ON inv_stores(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_stores_project_id_idx ON inv_stores(project_id);
CREATE INDEX IF NOT EXISTS inv_stores_site_store_id_idx ON inv_stores(site_store_id);
CREATE INDEX IF NOT EXISTS inv_stores_storekeeper_id_idx ON inv_stores(storekeeper_id);
CREATE INDEX IF NOT EXISTS inv_bins_company_id_project_id_idx ON inv_bins(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_bins_project_id_idx ON inv_bins(project_id);
CREATE INDEX IF NOT EXISTS inv_bins_store_id_idx ON inv_bins(store_id);
CREATE INDEX IF NOT EXISTS inv_stock_company_id_project_id_idx ON inv_stock(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_stock_project_id_idx ON inv_stock(project_id);
CREATE INDEX IF NOT EXISTS inv_stock_store_id_idx ON inv_stock(store_id);
CREATE INDEX IF NOT EXISTS inv_stock_item_id_idx ON inv_stock(item_id);
CREATE INDEX IF NOT EXISTS inv_stock_moves_company_id_project_id_idx ON inv_stock_moves(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_stock_moves_project_id_idx ON inv_stock_moves(project_id);
CREATE INDEX IF NOT EXISTS inv_stock_moves_store_id_idx ON inv_stock_moves(store_id);
CREATE INDEX IF NOT EXISTS inv_stock_moves_item_id_idx ON inv_stock_moves(item_id);
CREATE INDEX IF NOT EXISTS inv_stock_moves_budget_line_id_idx ON inv_stock_moves(budget_line_id);
CREATE INDEX IF NOT EXISTS inv_opening_stock_company_id_project_id_idx ON inv_opening_stock(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_opening_stock_project_id_idx ON inv_opening_stock(project_id);
CREATE INDEX IF NOT EXISTS inv_opening_lines_company_id_project_id_idx ON inv_opening_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_opening_lines_project_id_idx ON inv_opening_lines(project_id);
CREATE INDEX IF NOT EXISTS inv_opening_lines_opening_id_idx ON inv_opening_lines(opening_id);
CREATE INDEX IF NOT EXISTS inv_opening_lines_store_id_idx ON inv_opening_lines(store_id);
CREATE INDEX IF NOT EXISTS inv_opening_lines_bin_id_idx ON inv_opening_lines(bin_id);
CREATE INDEX IF NOT EXISTS inv_opening_lines_item_id_idx ON inv_opening_lines(item_id);
CREATE INDEX IF NOT EXISTS inv_lots_company_id_project_id_idx ON inv_lots(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_lots_project_id_idx ON inv_lots(project_id);
CREATE INDEX IF NOT EXISTS inv_lots_store_id_idx ON inv_lots(store_id);
CREATE INDEX IF NOT EXISTS inv_lots_item_id_idx ON inv_lots(item_id);
CREATE INDEX IF NOT EXISTS inv_grns_company_id_project_id_idx ON inv_grns(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_grns_project_id_idx ON inv_grns(project_id);
CREATE INDEX IF NOT EXISTS inv_grns_store_id_idx ON inv_grns(store_id);
CREATE INDEX IF NOT EXISTS inv_grns_order_id_idx ON inv_grns(order_id);
CREATE INDEX IF NOT EXISTS inv_grns_vendor_id_idx ON inv_grns(vendor_id);
CREATE INDEX IF NOT EXISTS inv_grn_lines_company_id_project_id_idx ON inv_grn_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_grn_lines_project_id_idx ON inv_grn_lines(project_id);
CREATE INDEX IF NOT EXISTS inv_grn_lines_grn_id_idx ON inv_grn_lines(grn_id);
CREATE INDEX IF NOT EXISTS inv_grn_lines_order_line_id_idx ON inv_grn_lines(order_line_id);
CREATE INDEX IF NOT EXISTS inv_grn_lines_schedule_id_idx ON inv_grn_lines(schedule_id);
CREATE INDEX IF NOT EXISTS inv_grn_lines_item_id_idx ON inv_grn_lines(item_id);
CREATE INDEX IF NOT EXISTS inv_grn_lines_budget_line_id_idx ON inv_grn_lines(budget_line_id);
CREATE INDEX IF NOT EXISTS inv_requisitions_company_id_project_id_idx ON inv_requisitions(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_requisitions_project_id_idx ON inv_requisitions(project_id);
CREATE INDEX IF NOT EXISTS inv_requisitions_store_id_idx ON inv_requisitions(store_id);
CREATE INDEX IF NOT EXISTS inv_requisitions_raised_by_idx ON inv_requisitions(raised_by);
CREATE INDEX IF NOT EXISTS inv_requisition_lines_company_id_project_id_idx ON inv_requisition_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_requisition_lines_project_id_idx ON inv_requisition_lines(project_id);
CREATE INDEX IF NOT EXISTS inv_requisition_lines_requisition_id_idx ON inv_requisition_lines(requisition_id);
CREATE INDEX IF NOT EXISTS inv_requisition_lines_budget_line_id_idx ON inv_requisition_lines(budget_line_id);
CREATE INDEX IF NOT EXISTS inv_requisition_lines_item_id_idx ON inv_requisition_lines(item_id);
CREATE INDEX IF NOT EXISTS inv_reservations_company_id_project_id_idx ON inv_reservations(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_reservations_project_id_idx ON inv_reservations(project_id);
CREATE INDEX IF NOT EXISTS inv_reservations_store_id_idx ON inv_reservations(store_id);
CREATE INDEX IF NOT EXISTS inv_reservations_item_id_idx ON inv_reservations(item_id);
CREATE INDEX IF NOT EXISTS inv_reservations_requisition_line_id_idx ON inv_reservations(requisition_line_id);
CREATE INDEX IF NOT EXISTS inv_issue_slips_company_id_project_id_idx ON inv_issue_slips(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_issue_slips_project_id_idx ON inv_issue_slips(project_id);
CREATE INDEX IF NOT EXISTS inv_issue_slips_store_id_idx ON inv_issue_slips(store_id);
CREATE INDEX IF NOT EXISTS inv_issue_slips_issued_to_idx ON inv_issue_slips(issued_to);
CREATE INDEX IF NOT EXISTS inv_issue_slips_plant_id_idx ON inv_issue_slips(plant_id);
CREATE INDEX IF NOT EXISTS inv_issue_slips_machine_id_idx ON inv_issue_slips(machine_id);
CREATE INDEX IF NOT EXISTS inv_issue_slips_subcontractor_id_idx ON inv_issue_slips(subcontractor_id);
CREATE INDEX IF NOT EXISTS inv_issue_slips_acknowledged_by_idx ON inv_issue_slips(acknowledged_by);
CREATE INDEX IF NOT EXISTS inv_returns_company_id_project_id_idx ON inv_returns(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_returns_project_id_idx ON inv_returns(project_id);
CREATE INDEX IF NOT EXISTS inv_returns_store_id_idx ON inv_returns(store_id);
CREATE INDEX IF NOT EXISTS inv_returns_slip_id_idx ON inv_returns(slip_id);
CREATE INDEX IF NOT EXISTS inv_return_lines_company_id_project_id_idx ON inv_return_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_return_lines_project_id_idx ON inv_return_lines(project_id);
CREATE INDEX IF NOT EXISTS inv_return_lines_return_id_idx ON inv_return_lines(return_id);
CREATE INDEX IF NOT EXISTS inv_return_lines_issue_line_id_idx ON inv_return_lines(issue_line_id);
CREATE INDEX IF NOT EXISTS inv_return_lines_item_id_idx ON inv_return_lines(item_id);
CREATE INDEX IF NOT EXISTS inv_transfers_company_id_project_id_idx ON inv_transfers(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_transfers_project_id_idx ON inv_transfers(project_id);
CREATE INDEX IF NOT EXISTS inv_transfers_from_store_id_idx ON inv_transfers(from_store_id);
CREATE INDEX IF NOT EXISTS inv_transfers_to_store_id_idx ON inv_transfers(to_store_id);
CREATE INDEX IF NOT EXISTS inv_transfers_company_id_to_project_id_idx ON inv_transfers(company_id,to_project_id);
CREATE INDEX IF NOT EXISTS inv_transfers_to_project_id_idx ON inv_transfers(to_project_id);
CREATE INDEX IF NOT EXISTS inv_transfer_lines_company_id_project_id_idx ON inv_transfer_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_transfer_lines_project_id_idx ON inv_transfer_lines(project_id);
CREATE INDEX IF NOT EXISTS inv_transfer_lines_transfer_id_idx ON inv_transfer_lines(transfer_id);
CREATE INDEX IF NOT EXISTS inv_transfer_lines_item_id_idx ON inv_transfer_lines(item_id);
CREATE INDEX IF NOT EXISTS inv_transfer_lines_to_item_id_idx ON inv_transfer_lines(to_item_id);
CREATE INDEX IF NOT EXISTS inv_transfer_lines_budget_line_id_idx ON inv_transfer_lines(budget_line_id);
CREATE INDEX IF NOT EXISTS inv_transfer_lines_to_budget_line_id_idx ON inv_transfer_lines(to_budget_line_id);
CREATE INDEX IF NOT EXISTS inv_counts_company_id_project_id_idx ON inv_counts(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_counts_project_id_idx ON inv_counts(project_id);
CREATE INDEX IF NOT EXISTS inv_counts_store_id_idx ON inv_counts(store_id);
CREATE INDEX IF NOT EXISTS inv_counts_second_counter_id_idx ON inv_counts(second_counter_id);
CREATE INDEX IF NOT EXISTS inv_count_lines_company_id_project_id_idx ON inv_count_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_count_lines_project_id_idx ON inv_count_lines(project_id);
CREATE INDEX IF NOT EXISTS inv_count_lines_count_id_idx ON inv_count_lines(count_id);
CREATE INDEX IF NOT EXISTS inv_count_lines_item_id_idx ON inv_count_lines(item_id);
CREATE INDEX IF NOT EXISTS inv_adjustments_company_id_project_id_idx ON inv_adjustments(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_adjustments_project_id_idx ON inv_adjustments(project_id);
CREATE INDEX IF NOT EXISTS inv_adjustments_store_id_idx ON inv_adjustments(store_id);
CREATE INDEX IF NOT EXISTS inv_adjustments_count_id_idx ON inv_adjustments(count_id);
CREATE INDEX IF NOT EXISTS inv_adjustment_lines_company_id_project_id_idx ON inv_adjustment_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_adjustment_lines_project_id_idx ON inv_adjustment_lines(project_id);
CREATE INDEX IF NOT EXISTS inv_adjustment_lines_adjustment_id_idx ON inv_adjustment_lines(adjustment_id);
CREATE INDEX IF NOT EXISTS inv_adjustment_lines_count_line_id_idx ON inv_adjustment_lines(count_line_id);
CREATE INDEX IF NOT EXISTS inv_adjustment_lines_item_id_idx ON inv_adjustment_lines(item_id);
CREATE INDEX IF NOT EXISTS inv_adjustment_lines_budget_line_id_idx ON inv_adjustment_lines(budget_line_id);
CREATE INDEX IF NOT EXISTS inv_reorder_levels_company_id_project_id_idx ON inv_reorder_levels(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_reorder_levels_project_id_idx ON inv_reorder_levels(project_id);
CREATE INDEX IF NOT EXISTS inv_reorder_levels_store_id_idx ON inv_reorder_levels(store_id);
CREATE INDEX IF NOT EXISTS inv_reorder_levels_item_id_idx ON inv_reorder_levels(item_id);
CREATE INDEX IF NOT EXISTS inv_gate_passes_company_id_project_id_idx ON inv_gate_passes(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_gate_passes_project_id_idx ON inv_gate_passes(project_id);
CREATE INDEX IF NOT EXISTS inv_gate_passes_store_id_idx ON inv_gate_passes(store_id);
CREATE INDEX IF NOT EXISTS inv_gate_pass_lines_company_id_project_id_idx ON inv_gate_pass_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_gate_pass_lines_project_id_idx ON inv_gate_pass_lines(project_id);
CREATE INDEX IF NOT EXISTS inv_gate_pass_lines_gate_pass_id_idx ON inv_gate_pass_lines(gate_pass_id);
CREATE INDEX IF NOT EXISTS inv_gate_pass_lines_item_id_idx ON inv_gate_pass_lines(item_id);
-- The lines of the issue slips. Batching plants read this table since ERP-011.
ALTER TABLE inv_issues ADD COLUMN slip_id TEXT REFERENCES inv_issue_slips(id);
ALTER TABLE inv_issues ADD COLUMN inv_store_id TEXT REFERENCES inv_stores(id);
ALTER TABLE inv_issues ADD COLUMN requisition_line_id TEXT REFERENCES inv_requisition_lines(id);
ALTER TABLE inv_issues ADD COLUMN wbs_code TEXT;
ALTER TABLE inv_issues ADD COLUMN budget_line_id TEXT REFERENCES bud_lines(id);
ALTER TABLE inv_issues ADD COLUMN cost_code TEXT;
ALTER TABLE inv_issues ADD COLUMN rate_paise INTEGER;
ALTER TABLE inv_issues ADD COLUMN value_paise INTEGER;
ALTER TABLE inv_issues ADD COLUMN returned_milli INTEGER NOT NULL DEFAULT 0;
ALTER TABLE inv_issues ADD COLUMN recovery_paise INTEGER;
ALTER TABLE inv_issues ADD COLUMN event_id TEXT;
CREATE INDEX IF NOT EXISTS inv_issues_slip_id_idx ON inv_issues(slip_id);
CREATE INDEX IF NOT EXISTS inv_issues_inv_store_id_idx ON inv_issues(inv_store_id);
CREATE INDEX IF NOT EXISTS inv_issues_requisition_line_id_idx ON inv_issues(requisition_line_id);
CREATE INDEX IF NOT EXISTS inv_issues_budget_line_id_idx ON inv_issues(budget_line_id);
-- What Stores needs to know of an item.
ALTER TABLE mdm_item_profiles ADD COLUMN stock_unit TEXT;
ALTER TABLE mdm_item_profiles ADD COLUMN shelf_life_days INTEGER CHECK(shelf_life_days>0);
ALTER TABLE mdm_item_profiles ADD COLUMN scrap_item_id TEXT REFERENCES mdm_items(id);
CREATE INDEX IF NOT EXISTS mdm_item_profiles_scrap_item_id_idx ON mdm_item_profiles(scrap_item_id);
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.inv.p1601:default:*','ff.inv.p1601','default','*',0,'20261225049000_inv_core','2026-12-25','migration','2026-12-25','migration'),
('ff.inv.p1601:environment:development','ff.inv.p1601','environment','development',1,'20261225049000_inv_core','2026-12-25','migration','2026-12-25','migration'),
('ff.inv.p1601:environment:test','ff.inv.p1601','environment','test',1,'20261225049000_inv_core','2026-12-25','migration','2026-12-25','migration'),
('ff.inv.p1602:default:*','ff.inv.p1602','default','*',0,'20261225049000_inv_core','2026-12-25','migration','2026-12-25','migration'),
('ff.inv.p1602:environment:development','ff.inv.p1602','environment','development',1,'20261225049000_inv_core','2026-12-25','migration','2026-12-25','migration'),
('ff.inv.p1602:environment:test','ff.inv.p1602','environment','test',1,'20261225049000_inv_core','2026-12-25','migration','2026-12-25','migration'),
('ff.inv.p1603:default:*','ff.inv.p1603','default','*',0,'20261225049000_inv_core','2026-12-25','migration','2026-12-25','migration'),
('ff.inv.p1603:environment:development','ff.inv.p1603','environment','development',1,'20261225049000_inv_core','2026-12-25','migration','2026-12-25','migration'),
('ff.inv.p1603:environment:test','ff.inv.p1603','environment','test',1,'20261225049000_inv_core','2026-12-25','migration','2026-12-25','migration'),
('ff.inv.p1604:default:*','ff.inv.p1604','default','*',0,'20261225049000_inv_core','2026-12-25','migration','2026-12-25','migration'),
('ff.inv.p1604:environment:development','ff.inv.p1604','environment','development',1,'20261225049000_inv_core','2026-12-25','migration','2026-12-25','migration'),
('ff.inv.p1604:environment:test','ff.inv.p1604','environment','test',1,'20261225049000_inv_core','2026-12-25','migration','2026-12-25','migration'),
('ff.inv.p1605:default:*','ff.inv.p1605','default','*',0,'20261225049000_inv_core','2026-12-25','migration','2026-12-25','migration'),
('ff.inv.p1605:environment:development','ff.inv.p1605','environment','development',1,'20261225049000_inv_core','2026-12-25','migration','2026-12-25','migration'),
('ff.inv.p1605:environment:test','ff.inv.p1605','environment','test',1,'20261225049000_inv_core','2026-12-25','migration','2026-12-25','migration')
ON CONFLICT DO NOTHING;
-- Approval chains, provisional until Step 24. The limits live in these rows.
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('INV_OPENING:1','INV_OPENING',1,'[{"code":"PM","role":"PM","label":"Project Manager check"},{"code":"FIN","role":"ACCMGR","label":"Finance"},{"code":"PD","role":"PD","label":"Project Director","when":{"field":"amount","min":1000000000},"reason":"Below ₹1 crore"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('INV_REQ:1','INV_REQ',1,'[{"code":"SK","role":"SK","label":"Storekeeper check"},{"code":"PM","role":"PM","label":"Project Manager","when":{"field":"exception","equals":true},"reason":"In the plan, within budget and below ₹5 lakh"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('INV_GRN:1','INV_GRN',1,'[{"code":"SE","role":"SE","label":"Site Engineer check","when":{"field":"measured","equals":true},"reason":"Not received by measurement"},{"code":"QCE","role":"QCE","label":"Quality release","when":{"field":"hold","equals":true},"reason":"No item on quality hold"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('INV_GRN_EXCEPTION:1','INV_GRN_EXCEPTION',1,'[{"code":"PM","role":"PM","label":"Project Manager"},{"code":"PROCMGR","role":"PROCMGR","label":"Procurement Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance","when":{"field":"financePaise","min":1000000},"reason":"Cash purchase below ₹10,000"},{"code":"PD","role":"PD","label":"Project Director","when":{"field":"noOrder","equals":true},"reason":"The order will follow"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('INV_ISSUE:1','INV_ISSUE',1,'[{"code":"PM","role":"PM","label":"Project Manager","when":{"field":"freeIssue","equals":true},"reason":"No free issue above the limit"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('INV_RETURN:1','INV_RETURN',1,'[{"code":"SK","role":"SK","label":"Storekeeper check"},{"code":"PM","role":"PM","label":"Project Manager","when":{"field":"damagedPaise","min":2500000},"reason":"Damage below ₹25,000"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('INV_TRANSFER:1','INV_TRANSFER',1,'[{"code":"PMFROM","role":"PM","label":"Project Manager, sending"},{"code":"PMTO","role":"PM","label":"Project Manager, receiving","when":{"field":"betweenProjects","equals":true},"reason":"Within one project"},{"code":"FIN","role":"ACCMGR","label":"Finance","when":{"field":"betweenProjects","equals":true},"reason":"Within one project"},{"code":"PD","role":"PD","label":"Project Director","when":{"field":"betweenPaise","min":50000000},"reason":"Below ₹5 lakh"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('INV_GATEPASS:1','INV_GATEPASS',1,'[{"code":"PM","role":"PM","label":"Project Manager","when":{"field":"approval","equals":true},"reason":"Returnable and below ₹50,000"},{"code":"FIN","role":"ACCMGR","label":"Finance","when":{"field":"sale","equals":true},"reason":"No sale value"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('INV_ADJUST:1','INV_ADJUST',1,'[{"code":"SACC","role":"SACC","label":"Site Accountant check","when":{"field":"siteAccountant","equals":true},"reason":"no Site Accountant on this project"},{"code":"QCE","role":"QCE","label":"Quality check","when":{"field":"shelfLife","equals":true},"reason":"Not past its shelf life"},{"code":"PM","role":"PM","label":"Project Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance"},{"code":"PD","role":"PD","label":"Project Director","when":{"field":"amount","min":10000000},"reason":"Below ₹1 lakh"},{"code":"DIR","role":"DIR","label":"Director","when":{"field":"amount","min":100000000},"reason":"Below ₹10 lakh"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('INV_VALUE_REDUCTION:1','INV_VALUE_REDUCTION',1,'[{"code":"PM","role":"PM","label":"Project Manager check"},{"code":"FIN","role":"ACCMGR","label":"Finance"},{"code":"CFO","role":"CFO","label":"CFO","when":{"field":"amount","min":10000000},"reason":"Below ₹1 lakh in the month"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('INV_RECON:1','INV_RECON',1,'[{"code":"SE","role":"SE","label":"Site Engineer check","when":{"field":"makerRole","except":"SE"},"reason":"The Storekeeper checks it"},{"code":"SK","role":"SK","label":"Storekeeper check","when":{"field":"makerRole","except":"SK"},"reason":"The Site Engineer checks it"},{"code":"SACC","role":"SACC","label":"Site Accountant check","when":{"field":"siteAccountant","equals":true},"reason":"no Site Accountant on this project"},{"code":"PM","role":"PM","label":"Project Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance","when":{"field":"recovery","equals":true},"reason":"Nothing to recover"},{"code":"PD","role":"PD","label":"Project Director","when":{"field":"excessPaise","min":10000000},"reason":"Excess below ₹1 lakh"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('INV_REORDER:1','INV_REORDER',1,'[{"code":"PM","role":"PM","label":"Project Manager"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('INV_SCRAP:1','INV_SCRAP',1,'[{"code":"SE","role":"SE","label":"Site Engineer check"}]',1,'2026-12-25','migration','2026-12-25','migration')
ON CONFLICT DO NOTHING;
INSERT INTO core_signoff_chains(id,report_key,generated_by_role,approved_by_role,authorised_by_role,created_at,created_by,updated_at,updated_by) VALUES ('default-stores','stores','SK','PM','PD','2026-12-25','migration','2026-12-25','migration') ON CONFLICT DO NOTHING;
-- The menu. A page is added to it by the prompt that builds it.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/inv/opening-stock','Stores',14,'Stock before the ERP','inv.opening.import','folder','ff.inv.p1601',1,40,'2026-12-25','2026-12-25','migration','migration')
ON CONFLICT DO NOTHING;
