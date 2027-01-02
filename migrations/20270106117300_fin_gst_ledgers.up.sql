-- GST by registration (Step 23, ERP-173). The tax itself stands in the lines of the journals with its GSTIN. Here are
-- the dated rules, what a person or a rule decided about a credit, the confirmed month, its challans and the invoices
-- that the company makes itself under reverse charge. Every rule is confirmed with the tax adviser.
CREATE TABLE IF NOT EXISTS fin_gst_rules (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL, value TEXT NOT NULL, effective_from TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','BLOCKED'))
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_gst_rules_day_key ON fin_gst_rules(company_id,code,effective_from) WHERE deleted_at IS NULL;
-- STATEMENT: the paper is in GSTR-2B of the month. OVERRIDE: the credit is claimed without it, with a reason, approved by
-- the Accounts Manager and the CFO. REVERSED and RECLAIMED: not paid in time, and paid after that. COMMON: the share of
-- exempt supplies. TDS_CREDIT: GST that a client cut and that reached the cash ledger of the portal.
CREATE TABLE IF NOT EXISTS fin_gst_moves (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 number TEXT, gstin TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('STATEMENT','OVERRIDE','REVERSED','RECLAIMED','COMMON','TDS_CREDIT')),
 state TEXT NOT NULL DEFAULT 'APPROVED' CHECK(state IN ('SUBMITTED','RETURNED','APPROVED','REJECTED','WITHDRAWN')),
 month TEXT NOT NULL CHECK(month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'), moved_on TEXT NOT NULL,
 source_type TEXT, source_id TEXT, source_no TEXT, partner_code TEXT, partner_name TEXT,
 cgst_paise INTEGER NOT NULL DEFAULT 0 CHECK(cgst_paise>=0), sgst_paise INTEGER NOT NULL DEFAULT 0 CHECK(sgst_paise>=0),
 igst_paise INTEGER NOT NULL DEFAULT 0 CHECK(igst_paise>=0),
 basis TEXT CHECK(basis IS NULL OR json_valid(basis)), reason TEXT,
 CHECK(state='APPROVED' OR kind='OVERRIDE'),
 CHECK(kind<>'OVERRIDE' OR reason IS NOT NULL),
 CHECK(kind IN ('COMMON','TDS_CREDIT') OR source_id IS NOT NULL),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_gst_moves_statement_key ON fin_gst_moves(company_id,source_id) WHERE kind='STATEMENT' AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS fin_gst_moves_override_key ON fin_gst_moves(company_id,source_id) WHERE kind='OVERRIDE' AND state IN ('SUBMITTED','RETURNED','APPROVED') AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS fin_gst_moves_common_key ON fin_gst_moves(company_id,gstin,month) WHERE kind='COMMON' AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_gst_moves_month ON fin_gst_moves(company_id,gstin,month);
CREATE INDEX IF NOT EXISTS fin_gst_moves_source ON fin_gst_moves(company_id,source_id);
CREATE INDEX IF NOT EXISTS fin_gst_moves_project ON fin_gst_moves(project_id);
-- A confirmed month keeps its figures. What is entered into it later goes to the next month that is open.
CREATE TABLE IF NOT EXISTS fin_gst_months (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 gstin TEXT NOT NULL, month TEXT NOT NULL CHECK(month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
 due_on TEXT NOT NULL, figures TEXT NOT NULL CHECK(json_valid(figures)), cash_paise INTEGER NOT NULL CHECK(cash_paise>=0),
 confirmed_by TEXT NOT NULL REFERENCES iam_users(id), confirmed_on TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_gst_months_month_key ON fin_gst_months(company_id,gstin,month) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_gst_months_project ON fin_gst_months(project_id);
CREATE INDEX IF NOT EXISTS fin_gst_months_confirmed_by_idx ON fin_gst_months(confirmed_by);
-- The challan PMT-06 as the portal made it: CPIN when it is made there, CIN when the bank has the money. Nothing is sent.
CREATE TABLE IF NOT EXISTS fin_gst_challans (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 number TEXT NOT NULL, gstin TEXT NOT NULL, month_id TEXT NOT NULL REFERENCES fin_gst_months(id),
 state TEXT NOT NULL DEFAULT 'PREPARED' CHECK(state IN ('PREPARED','PAID','CANCELLED')),
 heads TEXT NOT NULL CHECK(json_valid(heads)), interest_paise INTEGER NOT NULL DEFAULT 0 CHECK(interest_paise>=0),
 total_paise INTEGER NOT NULL CHECK(total_paise>0), pay_on TEXT NOT NULL,
 cpin TEXT, cin TEXT, paid_on TEXT, paid_by TEXT REFERENCES iam_users(id), bank_account_id TEXT REFERENCES fin_bank_accounts(id),
 CHECK((state='PAID')=(cin IS NOT NULL)), CHECK((cin IS NULL)=(paid_on IS NULL)), CHECK((cin IS NULL)=(bank_account_id IS NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_gst_challans_number_key ON fin_gst_challans(company_id,number);
CREATE UNIQUE INDEX IF NOT EXISTS fin_gst_challans_cpin_key ON fin_gst_challans(company_id,cpin) WHERE cpin IS NOT NULL AND state<>'CANCELLED' AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS fin_gst_challans_cin_key ON fin_gst_challans(company_id,cin) WHERE cin IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS fin_gst_challans_open_key ON fin_gst_challans(month_id) WHERE state='PREPARED' AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_gst_challans_project ON fin_gst_challans(project_id);
CREATE INDEX IF NOT EXISTS fin_gst_challans_month_id_idx ON fin_gst_challans(month_id);
CREATE INDEX IF NOT EXISTS fin_gst_challans_paid_by_idx ON fin_gst_challans(paid_by);
CREATE INDEX IF NOT EXISTS fin_gst_challans_bank_account_id_idx ON fin_gst_challans(bank_account_id);
-- A supplier without a registration gives no tax invoice: the company makes it under reverse charge, one for a paper.
CREATE TABLE IF NOT EXISTS fin_gst_self_invoices (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 number TEXT NOT NULL, gstin TEXT NOT NULL, invoice_on TEXT NOT NULL,
 source_type TEXT NOT NULL, source_id TEXT NOT NULL, source_no TEXT NOT NULL,
 partner_code TEXT, partner_name TEXT NOT NULL, tax_paise INTEGER NOT NULL CHECK(tax_paise>0),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_gst_self_invoices_number_key ON fin_gst_self_invoices(company_id,number);
CREATE UNIQUE INDEX IF NOT EXISTS fin_gst_self_invoices_source_key ON fin_gst_self_invoices(company_id,source_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_gst_self_invoices_project ON fin_gst_self_invoices(project_id);
CREATE INDEX IF NOT EXISTS fin_journal_lines_gstin ON fin_journal_lines(company_id,gstin,account_id) WHERE gstin IS NOT NULL;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('FIN_GST_ITC:1','FIN_GST_ITC',1,'[{"code": "ACCMGR", "role": "ACCMGR", "label": "Accounts Manager", "when": {"field": "makerRole", "except": "ACCMGR"}, "reason": "The Accounts Manager made the paper"}, {"code": "CFO", "role": "CFO", "label": "CFO"}]',1,'2027-01-06','migration','2027-01-06','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/finance/gst','Accounts',11,'GST ledgers','fin.gst.view','folder','ff.fin.p2332',1,29,'2027-01-06','2027-01-06','migration','migration') ON CONFLICT DO NOTHING;
