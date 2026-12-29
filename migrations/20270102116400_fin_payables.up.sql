-- Accounts payable (Step 23, ERP-164): supplier bills with their match against the order and the receipt, the bill of
-- machine hire and of a service, the bill without an order, debit notes to suppliers and the TDS of each bill and advance.
CREATE TABLE IF NOT EXISTS fin_ap_bills (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 number TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('GOODS','HIRE','SERVICE','DIRECT')),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','APPROVED','REJECTED','WITHDRAWN')),
 partner_code TEXT NOT NULL, partner_name TEXT NOT NULL,
 partner_gstin TEXT, our_gstin TEXT, interstate INTEGER NOT NULL DEFAULT 0 CHECK(interstate IN (0,1)),
 invoice_no TEXT NOT NULL, invoice_key TEXT NOT NULL, invoice_date TEXT NOT NULL, received_on TEXT NOT NULL,
 financial_year TEXT NOT NULL, due_on TEXT, due_word TEXT,
 place TEXT NOT NULL DEFAULT 'PROJECT' CHECK(place IN ('PROJECT','HO')), department TEXT, expense_head TEXT, note TEXT,
 reverse_charge INTEGER NOT NULL DEFAULT 0 CHECK(reverse_charge IN (0,1)),
 taxable_paise INTEGER NOT NULL CHECK(taxable_paise>0),
 cgst_paise INTEGER NOT NULL DEFAULT 0 CHECK(cgst_paise>=0), sgst_paise INTEGER NOT NULL DEFAULT 0 CHECK(sgst_paise>=0),
 igst_paise INTEGER NOT NULL DEFAULT 0 CHECK(igst_paise>=0), reverse_paise INTEGER NOT NULL DEFAULT 0 CHECK(reverse_paise>=0),
 rounding_paise INTEGER NOT NULL DEFAULT 0, total_paise INTEGER NOT NULL CHECK(total_paise>0),
 tds_code TEXT, tds_base_paise INTEGER NOT NULL DEFAULT 0, tds_paise INTEGER NOT NULL DEFAULT 0 CHECK(tds_paise>=0), tds_json TEXT CHECK(tds_json IS NULL OR json_valid(tds_json)),
 hold_reason TEXT, held_by TEXT REFERENCES iam_users(id), held_on TEXT,
 match_json TEXT CHECK(match_json IS NULL OR json_valid(match_json)), matched_at TEXT, approved_on TEXT,
 CHECK(taxable_paise+cgst_paise+sgst_paise+igst_paise+rounding_paise=total_paise),
 CHECK(reverse_charge=0 OR cgst_paise+sgst_paise+igst_paise=0),
 CHECK((place='HO')=(department IS NOT NULL)),
 CHECK((kind='DIRECT')=(expense_head IS NOT NULL)),
 CHECK((hold_reason IS NULL)=(held_by IS NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_ap_bills_number_key ON fin_ap_bills(company_id,number);
-- One invoice number of a supplier in a financial year, once. A refused bill gives its number free.
CREATE UNIQUE INDEX IF NOT EXISTS fin_ap_bills_invoice_key ON fin_ap_bills(company_id,partner_code,financial_year,invoice_key) WHERE deleted_at IS NULL AND state NOT IN ('REJECTED','WITHDRAWN');
CREATE INDEX IF NOT EXISTS fin_ap_bills_project ON fin_ap_bills(project_id,company_id,state,invoice_date);
CREATE INDEX IF NOT EXISTS fin_ap_bills_twin ON fin_ap_bills(company_id,partner_code,invoice_date,total_paise);
CREATE INDEX IF NOT EXISTS fin_ap_bills_held_by_idx ON fin_ap_bills(held_by);
CREATE TABLE IF NOT EXISTS fin_ap_bill_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 bill_id TEXT NOT NULL REFERENCES fin_ap_bills(id), position INTEGER NOT NULL CHECK(position>0),
 order_line_id TEXT REFERENCES proc_order_lines(id), grn_line_id TEXT REFERENCES inv_grn_lines(id),
 agreement_id TEXT REFERENCES plant_actions(id), machine_id TEXT REFERENCES plant_machines(id), month TEXT,
 description TEXT NOT NULL, hsn TEXT,
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0), unit TEXT NOT NULL,
 rate_paise INTEGER NOT NULL CHECK(rate_paise>=0), taxable_paise INTEGER NOT NULL CHECK(taxable_paise>0),
 gst_code TEXT, cgst_paise INTEGER NOT NULL DEFAULT 0 CHECK(cgst_paise>=0), sgst_paise INTEGER NOT NULL DEFAULT 0 CHECK(sgst_paise>=0),
 igst_paise INTEGER NOT NULL DEFAULT 0 CHECK(igst_paise>=0), reverse_paise INTEGER NOT NULL DEFAULT 0 CHECK(reverse_paise>=0),
 itc_blocked INTEGER NOT NULL DEFAULT 0 CHECK(itc_blocked IN (0,1)), itc_reason TEXT,
 wbs_code TEXT, cost_code TEXT, budget_line_id TEXT REFERENCES bud_lines(id),
 -- The part of the value of the receipt that this line takes, and what goes back with a debit note, fixed on the approval.
 received_paise INTEGER NOT NULL DEFAULT 0, claim_paise INTEGER NOT NULL DEFAULT 0 CHECK(claim_paise>=0),
 -- The person who had the service done says that it is done.
 done_milli INTEGER CHECK(done_milli>=0), done_by TEXT REFERENCES iam_users(id), done_on TEXT, done_note TEXT,
 CHECK((done_milli IS NULL)=(done_by IS NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_ap_bill_lines_position_key ON fin_ap_bill_lines(bill_id,position) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_ap_bill_lines_scope_idx ON fin_ap_bill_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS fin_ap_bill_lines_project_id_idx ON fin_ap_bill_lines(project_id);
CREATE INDEX IF NOT EXISTS fin_ap_bill_lines_order_line_id_idx ON fin_ap_bill_lines(order_line_id);
CREATE INDEX IF NOT EXISTS fin_ap_bill_lines_grn_line_id_idx ON fin_ap_bill_lines(grn_line_id);
CREATE INDEX IF NOT EXISTS fin_ap_bill_lines_agreement_id_idx ON fin_ap_bill_lines(agreement_id);
CREATE INDEX IF NOT EXISTS fin_ap_bill_lines_machine_id_idx ON fin_ap_bill_lines(machine_id);
CREATE INDEX IF NOT EXISTS fin_ap_bill_lines_budget_line_id_idx ON fin_ap_bill_lines(budget_line_id);
CREATE INDEX IF NOT EXISTS fin_ap_bill_lines_done_by_idx ON fin_ap_bill_lines(done_by);
-- What a supplier billed above the order, the receipt or the log. It is approved with its bill.
CREATE TABLE IF NOT EXISTS fin_ap_debit_notes (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 number TEXT NOT NULL, bill_id TEXT NOT NULL REFERENCES fin_ap_bills(id),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','APPROVED','CANCELLED')),
 reason TEXT NOT NULL, lines_json TEXT NOT NULL CHECK(json_valid(lines_json)),
 taxable_paise INTEGER NOT NULL CHECK(taxable_paise>0), cgst_paise INTEGER NOT NULL DEFAULT 0 CHECK(cgst_paise>=0),
 sgst_paise INTEGER NOT NULL DEFAULT 0 CHECK(sgst_paise>=0), igst_paise INTEGER NOT NULL DEFAULT 0 CHECK(igst_paise>=0),
 total_paise INTEGER NOT NULL, approved_on TEXT,
 CHECK(taxable_paise+cgst_paise+sgst_paise+igst_paise=total_paise),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_ap_debit_notes_number_key ON fin_ap_debit_notes(company_id,number);
CREATE UNIQUE INDEX IF NOT EXISTS fin_ap_debit_notes_bill_key ON fin_ap_debit_notes(bill_id) WHERE deleted_at IS NULL AND state<>'CANCELLED';
CREATE INDEX IF NOT EXISTS fin_ap_debit_notes_project_id_idx ON fin_ap_debit_notes(project_id);
-- The TDS of a supplier in a year, one row for each bill and each advance: the threshold and the lower deduction
-- certificate are counted from here. A bill takes off what an advance of its order was taxed for.
CREATE TABLE IF NOT EXISTS fin_ap_tds (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 partner_code TEXT NOT NULL, financial_year TEXT NOT NULL, section_code TEXT NOT NULL,
 source TEXT NOT NULL CHECK(source IN ('BILL','ADVANCE')), source_id TEXT NOT NULL, source_no TEXT NOT NULL,
 order_id TEXT REFERENCES proc_orders(id), counted_on TEXT NOT NULL,
 amount_paise INTEGER NOT NULL CHECK(amount_paise>=0), advance_paise INTEGER NOT NULL DEFAULT 0 CHECK(advance_paise>=0),
 taxed_paise INTEGER NOT NULL DEFAULT 0 CHECK(taxed_paise>=0), rate_bp INTEGER NOT NULL DEFAULT 0 CHECK(rate_bp>=0),
 tds_paise INTEGER NOT NULL DEFAULT 0 CHECK(tds_paise>=0), certificate_no TEXT, certificate_paise INTEGER NOT NULL DEFAULT 0,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_ap_tds_source_key ON fin_ap_tds(company_id,source,source_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_ap_tds_partner ON fin_ap_tds(company_id,partner_code,financial_year,section_code);
CREATE INDEX IF NOT EXISTS fin_ap_tds_order_id_idx ON fin_ap_tds(order_id);
CREATE INDEX IF NOT EXISTS fin_ap_tds_project ON fin_ap_tds(project_id);
-- Who approves a supplier bill. The rows decide; the maker never approves the own bill. The limit of the CFO is an option.
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('FIN_AP_BILL:1','FIN_AP_BILL',1,'[{"code": "ACCMGR", "role": "ACCMGR", "label": "Accounts Manager", "when": {"field": "makerRole", "except": "ACCMGR"}, "reason": "The Accounts Manager made the bill"}, {"code": "CFO", "role": "CFO", "label": "CFO", "when": {"any": [{"field": "cfo", "equals": true}, {"field": "makerRole", "equals": "ACCMGR"}]}, "reason": "Below the limit of the CFO"}]',1,'2027-01-02','migration','2027-01-02','migration'),
('FIN_AP_DIRECT:1','FIN_AP_DIRECT',1,'[{"code": "HEAD", "role": "PM", "label": "Project Manager", "when": {"field": "place", "equals": "PROJECT"}, "reason": "A bill of the head office"}, {"code": "HOHEAD", "role": "DIR", "label": "Director", "when": {"field": "place", "equals": "HO"}, "reason": "A bill of a project"}, {"code": "ACCMGR", "role": "ACCMGR", "label": "Accounts Manager", "when": {"field": "makerRole", "except": "ACCMGR"}, "reason": "The Accounts Manager made the bill"}, {"code": "CFO", "role": "CFO", "label": "CFO", "when": {"any": [{"field": "cfo", "equals": true}, {"field": "makerRole", "equals": "ACCMGR"}]}, "reason": "Below the limit of the CFO"}]',1,'2027-01-02','migration','2027-01-02','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/finance/payables','Accounts',11,'Supplier bills','fin.ap.view','folder','ff.fin.p2323',1,15,'2027-01-02','2027-01-02','migration','migration') ON CONFLICT DO NOTHING;
