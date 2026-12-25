-- Subcontracts: the register of subcontractors, work orders, the documents of the later steps, the options and the tax lines.
-- Money in paise, quantities in thousandths, percentages in basis points.
CREATE TABLE IF NOT EXISTS ctr_subcontractors (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 partner_id TEXT NOT NULL REFERENCES mdm_catalog(id),
 constitution TEXT NOT NULL CHECK(constitution IN ('INDIVIDUAL','HUF','FIRM','COMPANY','LLP','OTHER')),
 trades TEXT NOT NULL DEFAULT '[]',
 projects TEXT NOT NULL DEFAULT '[]',
 categories TEXT NOT NULL DEFAULT '{}',
 city TEXT,
 state_name TEXT,
 pan_status TEXT NOT NULL DEFAULT 'NOT_SEEN' CHECK(pan_status IN ('SEEN','NOT_SEEN')),
 pan TEXT,
 gst_status TEXT NOT NULL CHECK(gst_status IN ('REGISTERED','COMPOSITION','NOT_REGISTERED')),
 gst_state TEXT,
 gstin TEXT,
 msme_category TEXT CHECK(msme_category IN ('MICRO','SMALL','MEDIUM')),
 msme_no TEXT,
 labour_licence_no TEXT,
 labour_licence_to TEXT,
 pf_code TEXT,
 esi_code TEXT,
 compensation_policy_no TEXT,
 compensation_policy_to TEXT,
 bocw_no TEXT,
 lower_tds_no TEXT,
 lower_tds_bp INTEGER CHECK(lower_tds_bp>=0),
 lower_tds_limit_paise INTEGER CHECK(lower_tds_limit_paise>0),
 lower_tds_from TEXT,
 lower_tds_to TEXT,
 source TEXT NOT NULL DEFAULT 'NEW' CHECK(source IN ('NEW','OPENING')),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED','ON_HOLD','BLACKLISTED','EXPIRED')),
 approved_on TEXT,
 UNIQUE(company_id,reference),
 UNIQUE(company_id,partner_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS ctr_subcontractor_docs (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 subcontractor_id TEXT NOT NULL REFERENCES ctr_subcontractors(id),
 kind TEXT NOT NULL,
 number TEXT,
 valid_to TEXT,
 file_id TEXT REFERENCES core_files(id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS ctr_work_orders (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 source TEXT NOT NULL CHECK(source IN ('CS','NEGOTIATED','OPENING')),
 comparison_id TEXT REFERENCES proc_comparisons(id),
 subcontractor_id TEXT NOT NULL REFERENCES ctr_subcontractors(id),
 type TEXT NOT NULL CHECK(type IN ('ITEM_RATE','LABOUR_RATE','LUMP_SUM')),
 title TEXT,
 paper_no TEXT,
 ordered_on TEXT NOT NULL,
 starts_on TEXT,
 ends_on TEXT,
 revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
 amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 reason TEXT,
 route TEXT,
 retention_bp INTEGER NOT NULL DEFAULT 0 CHECK(retention_bp>=0),
 retention_rule TEXT,
 retention_due_on TEXT,
 security_bp INTEGER NOT NULL DEFAULT 0 CHECK(security_bp>=0),
 advance_bp INTEGER NOT NULL DEFAULT 0 CHECK(advance_bp>=0),
 advance_recovery_bp INTEGER NOT NULL DEFAULT 0 CHECK(advance_recovery_bp>=0),
 tds_section TEXT,
 gst_mode TEXT NOT NULL DEFAULT 'FORWARD' CHECK(gst_mode IN ('FORWARD','REVERSE','NONE')),
 gst_bp INTEGER CHECK(gst_bp>=0),
 payment_days INTEGER CHECK(payment_days>=0),
 ld_terms TEXT,
 tolerance_bp INTEGER NOT NULL DEFAULT 0 CHECK(tolerance_bp>=0),
 terms TEXT,
 guarantee_no TEXT,
 guarantee_to TEXT,
 last_bill_no TEXT,
 last_bill_on TEXT,
 retention_held_paise INTEGER NOT NULL DEFAULT 0 CHECK(retention_held_paise>=0),
 security_held_paise INTEGER NOT NULL DEFAULT 0 CHECK(security_held_paise>=0),
 advance_paid_paise INTEGER NOT NULL DEFAULT 0 CHECK(advance_paid_paise>=0),
 advance_paid_on TEXT,
 advance_recovered_paise INTEGER NOT NULL DEFAULT 0 CHECK(advance_recovered_paise>=0),
 closed_before INTEGER NOT NULL DEFAULT 0 CHECK(closed_before IN (0,1)),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED','ISSUED','CLOSED','CANCELLED')),
 approved_on TEXT,
 closed_on TEXT,
 UNIQUE(company_id,reference),
 CHECK(advance_recovered_paise<=advance_paid_paise),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS ctr_work_order_items (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 work_order_id TEXT NOT NULL REFERENCES ctr_work_orders(id),
 position INTEGER NOT NULL DEFAULT 0 CHECK(position>=0),
 description TEXT NOT NULL,
 boq_line_id TEXT,
 client_boq_code TEXT,
 client_rate_paise INTEGER CHECK(client_rate_paise>=0),
 wbs_code TEXT NOT NULL,
 budget_line_id TEXT REFERENCES bud_lines(id),
 cost_code TEXT,
 activity_id TEXT,
 unit TEXT NOT NULL,
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 rate_paise INTEGER NOT NULL CHECK(rate_paise>0),
 amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 certified_milli INTEGER NOT NULL DEFAULT 0 CHECK(certified_milli>=0),
 certified_paise INTEGER NOT NULL DEFAULT 0 CHECK(certified_paise>=0),
 event_id TEXT,
 gate_result TEXT,
 gate_words TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS ctr_wo_free_issue (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 work_order_id TEXT NOT NULL REFERENCES ctr_work_orders(id),
 item_id TEXT REFERENCES mdm_items(id),
 name TEXT NOT NULL,
 wbs_code TEXT,
 unit TEXT NOT NULL,
 allowance_bp INTEGER NOT NULL DEFAULT 0 CHECK(allowance_bp>=0),
 basis TEXT NOT NULL DEFAULT 'ISSUE_RATE' CHECK(basis IN ('ISSUE_RATE','ISSUE_RATE_PLUS_PCT','FIXED')),
 markup_bp INTEGER NOT NULL DEFAULT 0 CHECK(markup_bp>=0),
 fixed_rate_paise INTEGER NOT NULL DEFAULT 0 CHECK(fixed_rate_paise>=0),
 issued_milli INTEGER NOT NULL DEFAULT 0 CHECK(issued_milli>=0),
 accounted_milli INTEGER NOT NULL DEFAULT 0 CHECK(accounted_milli>=0),
 CHECK(accounted_milli<=issued_milli),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS ctr_wo_chargeable (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 work_order_id TEXT NOT NULL REFERENCES ctr_work_orders(id),
 item_id TEXT REFERENCES mdm_items(id),
 name TEXT NOT NULL,
 unit TEXT NOT NULL,
 handling_bp INTEGER NOT NULL DEFAULT 0 CHECK(handling_bp>=0),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS ctr_measurements (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 work_order_id TEXT NOT NULL REFERENCES ctr_work_orders(id),
 book_no TEXT,
 book_page INTEGER CHECK(book_page>0),
 measured_from TEXT,
 measured_to TEXT,
 amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 state TEXT NOT NULL DEFAULT 'DRAFT',
 signed_by TEXT,
 signed_at TEXT,
 checked_on TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS ctr_measurement_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 measurement_id TEXT NOT NULL REFERENCES ctr_measurements(id),
 work_order_item_id TEXT NOT NULL REFERENCES ctr_work_order_items(id),
 position INTEGER NOT NULL DEFAULT 0 CHECK(position>=0),
 description TEXT,
 quantity_milli INTEGER NOT NULL DEFAULT 0 CHECK(quantity_milli>=0),
 amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS ctr_bills (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 work_order_id TEXT NOT NULL REFERENCES ctr_work_orders(id),
 running_no INTEGER NOT NULL CHECK(running_no>0),
 billed_on TEXT,
 period_from TEXT,
 period_to TEXT,
 final INTEGER NOT NULL DEFAULT 0 CHECK(final IN (0,1)),
 invoice_no TEXT,
 invoice_on TEXT,
 gross_paise INTEGER NOT NULL DEFAULT 0 CHECK(gross_paise>=0),
 net_paise INTEGER NOT NULL DEFAULT 0,
 due_on TEXT,
 hold_words TEXT,
 state TEXT NOT NULL DEFAULT 'DRAFT',
 approved_on TEXT,
 UNIQUE(company_id,reference),
 UNIQUE(work_order_id,running_no),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS ctr_bill_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 bill_id TEXT NOT NULL REFERENCES ctr_bills(id),
 work_order_item_id TEXT NOT NULL REFERENCES ctr_work_order_items(id),
 measurement_id TEXT REFERENCES ctr_measurements(id),
 quantity_milli INTEGER NOT NULL DEFAULT 0,
 rate_paise INTEGER NOT NULL DEFAULT 0 CHECK(rate_paise>=0),
 amount_paise INTEGER NOT NULL DEFAULT 0,
 event_id TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS ctr_bill_adjustments (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 bill_id TEXT NOT NULL REFERENCES ctr_bills(id),
 position INTEGER NOT NULL DEFAULT 0 CHECK(position>=0),
 code TEXT NOT NULL,
 name TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('ADD','DEDUCT')),
 base_paise INTEGER NOT NULL DEFAULT 0,
 rate_bp INTEGER,
 amount_paise INTEGER NOT NULL DEFAULT 0,
 source_type TEXT,
 source_id TEXT,
 level TEXT,
 note TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS ctr_advances (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 work_order_id TEXT NOT NULL REFERENCES ctr_work_orders(id),
 kind TEXT NOT NULL DEFAULT 'MOBILISATION',
 amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 recovery_bp INTEGER NOT NULL DEFAULT 0 CHECK(recovery_bp>=0),
 recovered_paise INTEGER NOT NULL DEFAULT 0 CHECK(recovered_paise>=0),
 guarantee_no TEXT,
 guarantee_to TEXT,
 state TEXT NOT NULL DEFAULT 'DRAFT',
 approved_on TEXT,
 paid_on TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS ctr_retention_releases (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 work_order_id TEXT NOT NULL REFERENCES ctr_work_orders(id),
 amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 due_on TEXT,
 reason TEXT,
 guarantee_no TEXT,
 guarantee_to TEXT,
 state TEXT NOT NULL DEFAULT 'DRAFT',
 approved_on TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS ctr_material_accounts (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 work_order_id TEXT NOT NULL REFERENCES ctr_work_orders(id),
 period_from TEXT NOT NULL,
 period_to TEXT NOT NULL,
 recovery_paise INTEGER NOT NULL DEFAULT 0 CHECK(recovery_paise>=0),
 state TEXT NOT NULL DEFAULT 'DRAFT',
 approved_on TEXT,
 bill_id TEXT REFERENCES ctr_bills(id),
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS ctr_material_account_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 account_id TEXT NOT NULL REFERENCES ctr_material_accounts(id),
 free_issue_id TEXT NOT NULL REFERENCES ctr_wo_free_issue(id),
 opening_milli INTEGER NOT NULL DEFAULT 0 CHECK(opening_milli>=0),
 issued_milli INTEGER NOT NULL DEFAULT 0 CHECK(issued_milli>=0),
 returned_milli INTEGER NOT NULL DEFAULT 0 CHECK(returned_milli>=0),
 due_milli INTEGER NOT NULL DEFAULT 0 CHECK(due_milli>=0),
 in_hand_milli INTEGER NOT NULL DEFAULT 0 CHECK(in_hand_milli>=0),
 excess_milli INTEGER NOT NULL DEFAULT 0,
 rate_paise INTEGER NOT NULL DEFAULT 0 CHECK(rate_paise>=0),
 recovery_paise INTEGER NOT NULL DEFAULT 0 CHECK(recovery_paise>=0),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS ctr_debit_notes (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 work_order_id TEXT NOT NULL REFERENCES ctr_work_orders(id),
 kind TEXT NOT NULL,
 day TEXT NOT NULL,
 words TEXT NOT NULL,
 amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 state TEXT NOT NULL DEFAULT 'DRAFT',
 answer TEXT CHECK(answer IN ('ACKNOWLEDGED','DISPUTED')),
 answer_words TEXT,
 answered_by TEXT,
 answered_at TEXT,
 approved_on TEXT,
 bill_id TEXT REFERENCES ctr_bills(id),
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS ctr_closures (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 work_order_id TEXT NOT NULL REFERENCES ctr_work_orders(id),
 kind TEXT NOT NULL CHECK(kind IN ('NO_DUES','CLOSE','CERTIFICATE')),
 data TEXT NOT NULL DEFAULT '{}',
 state TEXT NOT NULL DEFAULT 'DRAFT',
 approved_on TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS ctr_options (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 key TEXT NOT NULL,
 value TEXT NOT NULL,
 reason TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS ctr_tax_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL,
 name TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('ADD','DEDUCT')),
 base TEXT NOT NULL CHECK(base IN ('TAXABLE','GROSS','GROSS_GST')),
 rate_bp INTEGER CHECK(rate_bp>=0),
 amount_paise INTEGER CHECK(amount_paise>=0),
 section TEXT,
 state_split INTEGER NOT NULL DEFAULT 0 CHECK(state_split IN (0,1)),
 effective_from TEXT NOT NULL,
 effective_to TEXT,
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
 subcontractor_id TEXT REFERENCES ctr_subcontractors(id),
 work_order_id TEXT REFERENCES ctr_work_orders(id),
 note TEXT,
 reason TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ctr_subcontractors_scope_idx ON ctr_subcontractors(company_id,project_id);
CREATE INDEX IF NOT EXISTS ctr_subcontractors_project_id_idx ON ctr_subcontractors(project_id);
CREATE INDEX IF NOT EXISTS ctr_subcontractors_partner_id_idx ON ctr_subcontractors(partner_id);
CREATE INDEX IF NOT EXISTS ctr_subcontractor_docs_scope_idx ON ctr_subcontractor_docs(company_id,project_id);
CREATE INDEX IF NOT EXISTS ctr_subcontractor_docs_project_id_idx ON ctr_subcontractor_docs(project_id);
CREATE INDEX IF NOT EXISTS ctr_subcontractor_docs_subcontractor_id_idx ON ctr_subcontractor_docs(subcontractor_id);
CREATE INDEX IF NOT EXISTS ctr_subcontractor_docs_file_id_idx ON ctr_subcontractor_docs(file_id);
CREATE INDEX IF NOT EXISTS ctr_work_orders_scope_idx ON ctr_work_orders(company_id,project_id);
CREATE INDEX IF NOT EXISTS ctr_work_orders_project_id_idx ON ctr_work_orders(project_id);
CREATE INDEX IF NOT EXISTS ctr_work_orders_comparison_id_idx ON ctr_work_orders(comparison_id);
CREATE INDEX IF NOT EXISTS ctr_work_orders_subcontractor_id_idx ON ctr_work_orders(subcontractor_id);
CREATE INDEX IF NOT EXISTS ctr_work_order_items_scope_idx ON ctr_work_order_items(company_id,project_id);
CREATE INDEX IF NOT EXISTS ctr_work_order_items_project_id_idx ON ctr_work_order_items(project_id);
CREATE INDEX IF NOT EXISTS ctr_work_order_items_work_order_id_idx ON ctr_work_order_items(work_order_id);
CREATE INDEX IF NOT EXISTS ctr_work_order_items_budget_line_id_idx ON ctr_work_order_items(budget_line_id);
CREATE INDEX IF NOT EXISTS ctr_wo_free_issue_scope_idx ON ctr_wo_free_issue(company_id,project_id);
CREATE INDEX IF NOT EXISTS ctr_wo_free_issue_project_id_idx ON ctr_wo_free_issue(project_id);
CREATE INDEX IF NOT EXISTS ctr_wo_free_issue_work_order_id_idx ON ctr_wo_free_issue(work_order_id);
CREATE INDEX IF NOT EXISTS ctr_wo_free_issue_item_id_idx ON ctr_wo_free_issue(item_id);
CREATE INDEX IF NOT EXISTS ctr_wo_chargeable_scope_idx ON ctr_wo_chargeable(company_id,project_id);
CREATE INDEX IF NOT EXISTS ctr_wo_chargeable_project_id_idx ON ctr_wo_chargeable(project_id);
CREATE INDEX IF NOT EXISTS ctr_wo_chargeable_work_order_id_idx ON ctr_wo_chargeable(work_order_id);
CREATE INDEX IF NOT EXISTS ctr_wo_chargeable_item_id_idx ON ctr_wo_chargeable(item_id);
CREATE INDEX IF NOT EXISTS ctr_measurements_scope_idx ON ctr_measurements(company_id,project_id);
CREATE INDEX IF NOT EXISTS ctr_measurements_project_id_idx ON ctr_measurements(project_id);
CREATE INDEX IF NOT EXISTS ctr_measurements_work_order_id_idx ON ctr_measurements(work_order_id);
CREATE INDEX IF NOT EXISTS ctr_measurement_lines_scope_idx ON ctr_measurement_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS ctr_measurement_lines_project_id_idx ON ctr_measurement_lines(project_id);
CREATE INDEX IF NOT EXISTS ctr_measurement_lines_measurement_id_idx ON ctr_measurement_lines(measurement_id);
CREATE INDEX IF NOT EXISTS ctr_measurement_lines_work_order_item_id_idx ON ctr_measurement_lines(work_order_item_id);
CREATE INDEX IF NOT EXISTS ctr_bills_scope_idx ON ctr_bills(company_id,project_id);
CREATE INDEX IF NOT EXISTS ctr_bills_project_id_idx ON ctr_bills(project_id);
CREATE INDEX IF NOT EXISTS ctr_bills_work_order_id_idx ON ctr_bills(work_order_id);
CREATE INDEX IF NOT EXISTS ctr_bill_lines_scope_idx ON ctr_bill_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS ctr_bill_lines_project_id_idx ON ctr_bill_lines(project_id);
CREATE INDEX IF NOT EXISTS ctr_bill_lines_bill_id_idx ON ctr_bill_lines(bill_id);
CREATE INDEX IF NOT EXISTS ctr_bill_lines_work_order_item_id_idx ON ctr_bill_lines(work_order_item_id);
CREATE INDEX IF NOT EXISTS ctr_bill_lines_measurement_id_idx ON ctr_bill_lines(measurement_id);
CREATE INDEX IF NOT EXISTS ctr_bill_adjustments_scope_idx ON ctr_bill_adjustments(company_id,project_id);
CREATE INDEX IF NOT EXISTS ctr_bill_adjustments_project_id_idx ON ctr_bill_adjustments(project_id);
CREATE INDEX IF NOT EXISTS ctr_bill_adjustments_bill_id_idx ON ctr_bill_adjustments(bill_id);
CREATE INDEX IF NOT EXISTS ctr_advances_scope_idx ON ctr_advances(company_id,project_id);
CREATE INDEX IF NOT EXISTS ctr_advances_project_id_idx ON ctr_advances(project_id);
CREATE INDEX IF NOT EXISTS ctr_advances_work_order_id_idx ON ctr_advances(work_order_id);
CREATE INDEX IF NOT EXISTS ctr_retention_releases_scope_idx ON ctr_retention_releases(company_id,project_id);
CREATE INDEX IF NOT EXISTS ctr_retention_releases_project_id_idx ON ctr_retention_releases(project_id);
CREATE INDEX IF NOT EXISTS ctr_retention_releases_work_order_id_idx ON ctr_retention_releases(work_order_id);
CREATE INDEX IF NOT EXISTS ctr_material_accounts_scope_idx ON ctr_material_accounts(company_id,project_id);
CREATE INDEX IF NOT EXISTS ctr_material_accounts_project_id_idx ON ctr_material_accounts(project_id);
CREATE INDEX IF NOT EXISTS ctr_material_accounts_work_order_id_idx ON ctr_material_accounts(work_order_id);
CREATE INDEX IF NOT EXISTS ctr_material_accounts_bill_id_idx ON ctr_material_accounts(bill_id);
CREATE INDEX IF NOT EXISTS ctr_material_account_lines_scope_idx ON ctr_material_account_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS ctr_material_account_lines_project_id_idx ON ctr_material_account_lines(project_id);
CREATE INDEX IF NOT EXISTS ctr_material_account_lines_account_id_idx ON ctr_material_account_lines(account_id);
CREATE INDEX IF NOT EXISTS ctr_material_account_lines_free_issue_id_idx ON ctr_material_account_lines(free_issue_id);
CREATE INDEX IF NOT EXISTS ctr_debit_notes_scope_idx ON ctr_debit_notes(company_id,project_id);
CREATE INDEX IF NOT EXISTS ctr_debit_notes_project_id_idx ON ctr_debit_notes(project_id);
CREATE INDEX IF NOT EXISTS ctr_debit_notes_work_order_id_idx ON ctr_debit_notes(work_order_id);
CREATE INDEX IF NOT EXISTS ctr_debit_notes_bill_id_idx ON ctr_debit_notes(bill_id);
CREATE INDEX IF NOT EXISTS ctr_closures_scope_idx ON ctr_closures(company_id,project_id);
CREATE INDEX IF NOT EXISTS ctr_closures_project_id_idx ON ctr_closures(project_id);
CREATE INDEX IF NOT EXISTS ctr_closures_work_order_id_idx ON ctr_closures(work_order_id);
CREATE INDEX IF NOT EXISTS ctr_options_scope_idx ON ctr_options(company_id,project_id);
CREATE INDEX IF NOT EXISTS ctr_options_project_id_idx ON ctr_options(project_id);
CREATE INDEX IF NOT EXISTS ctr_tax_lines_scope_idx ON ctr_tax_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS ctr_tax_lines_project_id_idx ON ctr_tax_lines(project_id);
CREATE INDEX IF NOT EXISTS ctr_tax_lines_subcontractor_id_idx ON ctr_tax_lines(subcontractor_id);
CREATE INDEX IF NOT EXISTS ctr_tax_lines_work_order_id_idx ON ctr_tax_lines(work_order_id);
CREATE UNIQUE INDEX IF NOT EXISTS ctr_options_key_key ON ctr_options(company_id,key,coalesce(project_id,'')) WHERE deleted_at IS NULL;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.ctr.p1701:default:*','ff.ctr.p1701','default','*',0,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1701:environment:development','ff.ctr.p1701','environment','development',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1701:environment:test','ff.ctr.p1701','environment','test',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1702:default:*','ff.ctr.p1702','default','*',0,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1702:environment:development','ff.ctr.p1702','environment','development',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1702:environment:test','ff.ctr.p1702','environment','test',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1703:default:*','ff.ctr.p1703','default','*',0,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1703:environment:development','ff.ctr.p1703','environment','development',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1703:environment:test','ff.ctr.p1703','environment','test',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1704:default:*','ff.ctr.p1704','default','*',0,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1704:environment:development','ff.ctr.p1704','environment','development',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1704:environment:test','ff.ctr.p1704','environment','test',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1705:default:*','ff.ctr.p1705','default','*',0,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1705:environment:development','ff.ctr.p1705','environment','development',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1705:environment:test','ff.ctr.p1705','environment','test',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1706:default:*','ff.ctr.p1706','default','*',0,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1706:environment:development','ff.ctr.p1706','environment','development',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1706:environment:test','ff.ctr.p1706','environment','test',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1707:default:*','ff.ctr.p1707','default','*',0,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1707:environment:development','ff.ctr.p1707','environment','development',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1707:environment:test','ff.ctr.p1707','environment','test',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1708:default:*','ff.ctr.p1708','default','*',0,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1708:environment:development','ff.ctr.p1708','environment','development',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1708:environment:test','ff.ctr.p1708','environment','test',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1709:default:*','ff.ctr.p1709','default','*',0,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1709:environment:development','ff.ctr.p1709','environment','development',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1709:environment:test','ff.ctr.p1709','environment','test',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1710:default:*','ff.ctr.p1710','default','*',0,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1710:environment:development','ff.ctr.p1710','environment','development',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1710:environment:test','ff.ctr.p1710','environment','test',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1711:default:*','ff.ctr.p1711','default','*',0,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1711:environment:development','ff.ctr.p1711','environment','development',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1711:environment:test','ff.ctr.p1711','environment','test',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1712:default:*','ff.ctr.p1712','default','*',0,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1712:environment:development','ff.ctr.p1712','environment','development',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1712:environment:test','ff.ctr.p1712','environment','test',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1713:default:*','ff.ctr.p1713','default','*',0,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1713:environment:development','ff.ctr.p1713','environment','development',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1713:environment:test','ff.ctr.p1713','environment','test',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1714:default:*','ff.ctr.p1714','default','*',0,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1714:environment:development','ff.ctr.p1714','environment','development',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1714:environment:test','ff.ctr.p1714','environment','test',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1715:default:*','ff.ctr.p1715','default','*',0,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1715:environment:development','ff.ctr.p1715','environment','development',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1715:environment:test','ff.ctr.p1715','environment','test',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1716:default:*','ff.ctr.p1716','default','*',0,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1716:environment:development','ff.ctr.p1716','environment','development',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1716:environment:test','ff.ctr.p1716','environment','test',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1717:default:*','ff.ctr.p1717','default','*',0,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1717:environment:development','ff.ctr.p1717','environment','development',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1717:environment:test','ff.ctr.p1717','environment','test',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1718:default:*','ff.ctr.p1718','default','*',0,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1718:environment:development','ff.ctr.p1718','environment','development',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration'),
('ff.ctr.p1718:environment:test','ff.ctr.p1718','environment','test',1,'20261225061000_ctr_subcontracts','2026-12-25','migration','2026-12-25','migration')
ON CONFLICT DO NOTHING;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('CTR_SUB_REG:1','CTR_SUB_REG',1,'[{"code":"STEWARD","role":"MDSTEW","label":"PAN, GST and firm documents"},{"code":"BANK","role":"MDSTEW","label":"Bank account"},{"code":"HRMGR","role":"HRMGR","label":"Labour licence, PF, ESI and insurance"},{"code":"PM","role":"PM","label":"Project Manager of the first project"},{"code":"COMMGR","role":"COMMGR","label":"Commercial Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance"},{"code":"DIR","role":"DIR","label":"Director","when":{"field":"director","equals":true},"reason":"Not class A"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('CTR_WORK_CS:1','CTR_WORK_CS',1,'[{"code":"COMMGR","role":"COMMGR","label":"Commercial Manager check"},{"code":"PROCMGR","role":"PROCMGR","label":"Procurement Manager","when":{"field":"makerRole","except":"PROCMGR"},"reason":"maker is the Procurement Manager"},{"code":"PM","role":"PM","label":"Project Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance"},{"code":"PD","role":"PD","label":"Project Director","when":{"field":"amount","min":250000000},"reason":"Below ₹25 lakh"},{"code":"DIR","role":"DIR","label":"Director","when":{"field":"directorPaise","min":5000000000},"reason":"Below ₹5 crore and no line below cost"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('CTR_WO_RELEASE:1','CTR_WO_RELEASE',1,'[{"code":"COMMGR","role":"COMMGR","label":"Commercial Manager check"},{"code":"PROCMGR","role":"PROCMGR","label":"Procurement Manager","when":{"field":"makerRole","except":"PROCMGR"},"reason":"maker is the Procurement Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('CTR_WO:1','CTR_WO',1,'[{"code":"COMMGR","role":"COMMGR","label":"Commercial Manager check"},{"code":"PROCMGR","role":"PROCMGR","label":"Procurement Manager","when":{"field":"makerRole","except":"PROCMGR"},"reason":"maker is the Procurement Manager"},{"code":"PM","role":"PM","label":"Project Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance"},{"code":"PD","role":"PD","label":"Project Director","when":{"field":"amount","min":250000000},"reason":"Below ₹25 lakh"},{"code":"DIR","role":"DIR","label":"Director","when":{"field":"directorPaise","min":5000000000},"reason":"Below ₹5 crore and no line below cost"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('CTR_WO_OPENING:1','CTR_WO_OPENING',1,'[{"code":"COMMGR","role":"COMMGR","label":"Commercial Manager check"},{"code":"FIN","role":"ACCMGR","label":"Finance"},{"code":"PD","role":"PD","label":"Project Director"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('CTR_JMS:1','CTR_JMS',1,'[{"code":"QS","role":"QS","label":"Quantity Surveyor check"},{"code":"PM","role":"PM","label":"Project Manager test-check","when":{"field":"testCheck","equals":true},"reason":"No line to test-check"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('CTR_SUB_BILL:1','CTR_SUB_BILL',1,'[{"code":"SE","role":"SE","label":"Site Engineer check"},{"code":"SACC","role":"SACC","label":"Site Accountant check","when":{"field":"siteAccountant","equals":true},"reason":"no Site Accountant on this project"},{"code":"PM","role":"PM","label":"Project Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance"},{"code":"PD","role":"PD","label":"Project Director","when":{"field":"directorPaise","min":250000000},"reason":"Net below ₹25 lakh"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('CTR_ADVANCE:1','CTR_ADVANCE',1,'[{"code":"GUARANTEE","role":"ACC","label":"Bank guarantee check"},{"code":"PM","role":"PM","label":"Project Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance"},{"code":"PD","role":"PD","label":"Project Director","when":{"field":"amount","min":100000000},"reason":"Below ₹10 lakh"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('CTR_DEBIT_NOTE:1','CTR_DEBIT_NOTE',1,'[{"code":"PM","role":"PM","label":"Project Manager"},{"code":"PD","role":"PD","label":"Project Director","when":{"field":"amount","min":10000000},"reason":"Below ₹1 lakh"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('CTR_MAT_RECON:1','CTR_MAT_RECON',1,'[{"code":"SE","role":"SE","label":"Site Engineer check"},{"code":"PM","role":"PM","label":"Project Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance","when":{"field":"recovery","equals":true},"reason":"Nothing to recover"},{"code":"PD","role":"PD","label":"Project Director","when":{"field":"amount","min":10000000},"reason":"Recovery below ₹1 lakh"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('CTR_RET_RELEASE:1','CTR_RET_RELEASE',1,'[{"code":"SE","role":"SE","label":"Site Engineer check"},{"code":"QCE","role":"QCE","label":"Quality check"},{"code":"PM","role":"PM","label":"Project Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance"},{"code":"PD","role":"PD","label":"Project Director","when":{"field":"amount","min":50000000},"reason":"Below ₹5 lakh"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('CTR_NO_DUES:1','CTR_NO_DUES',1,'[{"code":"SK","role":"SK","label":"Material"},{"code":"PMSUP","role":"PMSUP","label":"Machines and tools"},{"code":"HSEE","role":"HSEE","label":"Safety and camp"},{"code":"HRMGR","role":"HRMGR","label":"Labour dues, PF and ESI"},{"code":"QCE","role":"QCE","label":"No open NCR"},{"code":"PM","role":"PM","label":"Project Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('CTR_WO_CLOSE:1','CTR_WO_CLOSE',1,'[{"code":"SE","role":"SE","label":"Final measurement"},{"code":"PM","role":"PM","label":"Project Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance"},{"code":"PD","role":"PD","label":"Project Director"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('CTR_SUB_CERT:1','CTR_SUB_CERT',1,'[{"code":"SE","role":"SE","label":"Site Engineer check"},{"code":"PM","role":"PM","label":"Project Manager"},{"code":"PD","role":"PD","label":"Project Director"}]',1,'2026-12-25','migration','2026-12-25','migration')
ON CONFLICT DO NOTHING;
INSERT INTO core_signoff_chains(id,report_key,generated_by_role,approved_by_role,authorised_by_role,created_at,created_by,updated_at,updated_by) VALUES ('default-subcontract','subcontract','QS','PM','PD','2026-12-25','migration','2026-12-25','migration') ON CONFLICT DO NOTHING;
-- The menu. Each prompt adds the entry of the page it builds.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/ctr/opening-work-orders','Subcontracts',14,'Work orders placed before the ERP','ctr.workorder.view','folder','ff.ctr.p1701',1,260,'2026-12-25','2026-12-25','migration','migration'),
('/ctr/settings/options','Subcontracts',14,'Options and taxes','ctr.subhome.view','settings','ff.ctr.p1701',1,270,'2026-12-25','2026-12-25','migration','migration')
ON CONFLICT DO NOTHING;
