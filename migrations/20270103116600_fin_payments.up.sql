-- Payments (Step 23, ERP-166): payment runs by priority with their approval and release, cheque books, critical
-- suppliers, the dated limits of payments and of cash, and the cash entries that are checked against them.
CREATE TABLE IF NOT EXISTS fin_pay_limits (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL CHECK(code IN ('CASH_PAYMENT','CASH_TRANSPORT','CASH_RECEIPT','BAND_CFO','BAND_DIR')),
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0), effective_from TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','BLOCKED'))
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_pay_limits_key ON fin_pay_limits(company_id,code,effective_from) WHERE deleted_at IS NULL;
CREATE TABLE IF NOT EXISTS fin_cash_cases (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL, name TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','BLOCKED'))
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_cash_cases_key ON fin_cash_cases(company_id,code) WHERE deleted_at IS NULL;
-- A run is filed under one project for its approval. It may pay lines of every project in `projects`.
CREATE TABLE IF NOT EXISTS fin_pay_runs (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 number TEXT NOT NULL, projects TEXT NOT NULL CHECK(json_valid(projects)),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','APPROVED','RELEASED','REJECTED','WITHDRAWN')),
 pay_on TEXT NOT NULL, due_to TEXT NOT NULL, limit_paise INTEGER NOT NULL CHECK(limit_paise>0),
 limit_from TEXT NOT NULL DEFAULT 'HAND' CHECK(limit_from IN ('HAND','FORECAST')),
 bank_account_id TEXT NOT NULL REFERENCES fin_bank_accounts(id), mode TEXT NOT NULL CHECK(mode IN ('BANK','CHEQUE')),
 held_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(held_json)), proposed_at TEXT NOT NULL,
 released_by TEXT REFERENCES iam_users(id), released_on TEXT, file_sha256 TEXT,
 CHECK((state='RELEASED')=(released_by IS NOT NULL)), CHECK((released_by IS NULL)=(released_on IS NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_pay_runs_number_key ON fin_pay_runs(company_id,number);
CREATE INDEX IF NOT EXISTS fin_pay_runs_project ON fin_pay_runs(project_id,company_id,state);
CREATE INDEX IF NOT EXISTS fin_pay_runs_bank_account_id_idx ON fin_pay_runs(bank_account_id);
CREATE INDEX IF NOT EXISTS fin_pay_runs_released_by_idx ON fin_pay_runs(released_by);
-- One line pays one paper. What it settles is what the advances gave back, the TDS of an advance and the money that goes out.
CREATE TABLE IF NOT EXISTS fin_pay_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 run_id TEXT NOT NULL REFERENCES fin_pay_runs(id), position INTEGER NOT NULL CHECK(position>0), number TEXT NOT NULL,
 -- FIN_AP_BILL, CTR_SUB_BILL, CTR_ADVANCE, CTR_RETENTION, PO_ADVANCE, and what later steps register.
 source TEXT NOT NULL,
 source_id TEXT NOT NULL, source_no TEXT NOT NULL, order_id TEXT REFERENCES proc_orders(id),
 partner_code TEXT NOT NULL, partner_name TEXT NOT NULL, about TEXT NOT NULL DEFAULT '',
 priority TEXT NOT NULL CHECK(priority IN ('STATUTORY','MSME','CRITICAL','DUE')), due_on TEXT,
 settled_paise INTEGER NOT NULL CHECK(settled_paise>0), recovered_paise INTEGER NOT NULL DEFAULT 0 CHECK(recovered_paise>=0),
 tds_paise INTEGER NOT NULL DEFAULT 0 CHECK(tds_paise>=0), tds_code TEXT, paid_paise INTEGER NOT NULL CHECK(paid_paise>=0),
 partner_bank_id TEXT NOT NULL REFERENCES mdm_partner_banks(id), ifsc TEXT NOT NULL, last4 TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'OPEN' CHECK(state IN ('OPEN','PAID','RETURNED','DROPPED')), drop_reason TEXT,
 cheque_no TEXT, bank_reference TEXT, cleared_on TEXT, returned_on TEXT, return_reason TEXT,
 CHECK(settled_paise=recovered_paise+tds_paise+paid_paise),
 CHECK((state='RETURNED')=(returned_on IS NOT NULL)), CHECK((returned_on IS NULL)=(return_reason IS NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_pay_lines_position_key ON fin_pay_lines(run_id,position);
-- A paper stands in one open proposal only. What was paid before counts from the lines that are PAID.
CREATE UNIQUE INDEX IF NOT EXISTS fin_pay_lines_open_key ON fin_pay_lines(company_id,source,source_id) WHERE state='OPEN' AND source<>'PO_ADVANCE' AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_pay_lines_source ON fin_pay_lines(company_id,source,source_id,state);
CREATE INDEX IF NOT EXISTS fin_pay_lines_partner ON fin_pay_lines(company_id,partner_code,project_id,state);
CREATE INDEX IF NOT EXISTS fin_pay_lines_project ON fin_pay_lines(project_id);
CREATE INDEX IF NOT EXISTS fin_pay_lines_order_id_idx ON fin_pay_lines(order_id);
CREATE INDEX IF NOT EXISTS fin_pay_lines_partner_bank_id_idx ON fin_pay_lines(partner_bank_id);
CREATE UNIQUE INDEX IF NOT EXISTS fin_pay_lines_reference_key ON fin_pay_lines(company_id,bank_reference) WHERE bank_reference IS NOT NULL AND deleted_at IS NULL;
CREATE TABLE IF NOT EXISTS fin_cheque_books (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 bank_account_id TEXT NOT NULL REFERENCES fin_bank_accounts(id),
 first_no INTEGER NOT NULL CHECK(first_no>0), last_no INTEGER NOT NULL, next_no INTEGER NOT NULL,
 CHECK(last_no>=first_no AND next_no BETWEEN first_no AND last_no+1)
);
CREATE INDEX IF NOT EXISTS fin_cheque_books_bank_account_id_idx ON fin_cheque_books(bank_account_id);
CREATE INDEX IF NOT EXISTS fin_cheque_books_account ON fin_cheque_books(company_id,bank_account_id);
-- A supplier or subcontractor that keeps the site working, up to a day, with its reason.
CREATE TABLE IF NOT EXISTS fin_pay_critical (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 partner_code TEXT NOT NULL, reason TEXT NOT NULL, ends_on TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS fin_pay_critical_partner ON fin_pay_critical(company_id,project_id,partner_code,ends_on);
CREATE INDEX IF NOT EXISTS fin_pay_critical_project ON fin_pay_critical(project_id);
CREATE TABLE IF NOT EXISTS fin_cash_entries (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 number TEXT NOT NULL, direction TEXT NOT NULL CHECK(direction IN ('OUT','IN')),
 kind TEXT NOT NULL CHECK(kind IN ('IMPREST','WAGES','PETTY','ADVANCE','TRANSPORT','STORE','MACHINE','SCRAP','HIRE_OUT','STAFF')),
 day TEXT NOT NULL, payee TEXT NOT NULL, payee_key TEXT NOT NULL, pan TEXT, phone TEXT,
 purpose TEXT NOT NULL, event_ref TEXT, imprest_no TEXT,
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0), day_paise INTEGER NOT NULL CHECK(day_paise>=amount_paise),
 limit_paise INTEGER CHECK(limit_paise>0),
 state TEXT NOT NULL CHECK(state IN ('ALLOWED','BLOCKED','ASKED','EXCEPTION','BANK','CANCELLED')),
 split INTEGER NOT NULL DEFAULT 0 CHECK(split IN (0,1)), case_code TEXT, reason TEXT,
 source_type TEXT, source_id TEXT, source_no TEXT,
 CHECK(direction='OUT' OR state IN ('ALLOWED','BLOCKED','CANCELLED')),
 CHECK((state IN ('ASKED','EXCEPTION'))<=(case_code IS NOT NULL)),
 CHECK((source_type IS NULL)=(source_id IS NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_cash_entries_number_key ON fin_cash_entries(company_id,number);
CREATE UNIQUE INDEX IF NOT EXISTS fin_cash_entries_source_key ON fin_cash_entries(company_id,source_type,source_id) WHERE source_id IS NOT NULL AND state IN ('ALLOWED','EXCEPTION') AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_cash_entries_day ON fin_cash_entries(company_id,direction,day,state);
CREATE INDEX IF NOT EXISTS fin_cash_entries_event ON fin_cash_entries(company_id,direction,event_ref);
CREATE INDEX IF NOT EXISTS fin_cash_entries_project ON fin_cash_entries(project_id);
-- The day of the last payment of a subcontractor bill, which the statements showed as its due date until now.
ALTER TABLE ctr_bills ADD COLUMN paid_on TEXT;
-- Who approves a payment run, and an exception of the cash limit. The bands are dated master data: `cfo` and `director`
-- are read from them when the run is sent. The maker never approves the own run.
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('FIN_PAYMENT:1','FIN_PAYMENT',1,'[{"code": "ACCMGR", "role": "ACCMGR", "label": "Accounts Manager", "when": {"field": "makerRole", "except": "ACCMGR"}, "reason": "The Accounts Manager made the run"}, {"code": "CFO", "role": "CFO", "label": "CFO", "when": {"any": [{"field": "cfo", "equals": true}, {"field": "makerRole", "equals": "ACCMGR"}]}, "reason": "Below the band of the CFO"}, {"code": "DIR", "role": "DIR", "label": "Director", "when": {"field": "director", "equals": true}, "reason": "Below the band of a Director"}]',1,'2027-01-03','migration','2027-01-03','migration'),
('FIN_CASH_EXCEPTION:1','FIN_CASH_EXCEPTION',1,'[{"code": "CFO", "role": "CFO", "label": "CFO"}]',1,'2027-01-03','migration','2027-01-03','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/finance/payment-runs','Accounts',11,'Payments','fin.cashpay.view','folder','ff.fin.p2325',1,16,'2027-01-03','2027-01-03','migration','migration') ON CONFLICT DO NOTHING;
