-- The books and the manual vouchers (Step 23, ERP-161). The books are read from fin_journals and are stored nowhere a
-- second time. A manual voucher is a paper of its own: the journal is written when the last approver agrees.
CREATE TABLE IF NOT EXISTS fin_vouchers (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 number TEXT NOT NULL,
 -- The project whose approvers see a voucher of the whole company.
 filed_under TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','APPROVED','REJECTED','WITHDRAWN')),
 voucher_on TEXT NOT NULL,
 reason TEXT NOT NULL CHECK(reason IN ('ACCRUAL','PROVISION','RECLASS','CORRECTION','OPENING','OTHER')),
 reason_words TEXT,
 corrects_id TEXT REFERENCES fin_journals(id),
 narration TEXT NOT NULL CHECK(length(narration)>=20),
 total_paise INTEGER NOT NULL CHECK(total_paise>0),
 reverse_on TEXT,
 journal_id TEXT REFERENCES fin_journals(id),
 CHECK((reason='OTHER')=(reason_words IS NOT NULL)),
 CHECK((reason='CORRECTION')=(corrects_id IS NOT NULL)),
 CHECK(reverse_on IS NULL OR (reason IN ('ACCRUAL','PROVISION') AND reverse_on>voucher_on)),
 CHECK((state='APPROVED')=(journal_id IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 FOREIGN KEY(company_id,filed_under) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_vouchers_number_key ON fin_vouchers(company_id,number);
CREATE INDEX IF NOT EXISTS fin_vouchers_day ON fin_vouchers(company_id,voucher_on,state);
CREATE INDEX IF NOT EXISTS fin_vouchers_project_id_idx ON fin_vouchers(project_id);
CREATE INDEX IF NOT EXISTS fin_vouchers_filed_under_idx ON fin_vouchers(filed_under);
CREATE INDEX IF NOT EXISTS fin_vouchers_corrects_id_idx ON fin_vouchers(corrects_id);
CREATE INDEX IF NOT EXISTS fin_vouchers_journal_id_idx ON fin_vouchers(journal_id);
CREATE INDEX IF NOT EXISTS fin_vouchers_back ON fin_vouchers(reverse_on) WHERE reverse_on IS NOT NULL;
CREATE TABLE IF NOT EXISTS fin_voucher_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 voucher_id TEXT NOT NULL REFERENCES fin_vouchers(id), position INTEGER NOT NULL CHECK(position>0),
 account_id TEXT NOT NULL REFERENCES fin_accounts(id),
 debit_paise INTEGER NOT NULL DEFAULT 0 CHECK(debit_paise>=0),
 credit_paise INTEGER NOT NULL DEFAULT 0 CHECK(credit_paise>=0),
 wbs_code TEXT, cost_code TEXT, cost_centre TEXT, department TEXT,
 CHECK((debit_paise=0)<>(credit_paise=0)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_voucher_lines_position_key ON fin_voucher_lines(voucher_id,position) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_voucher_lines_account_id_idx ON fin_voucher_lines(account_id);
CREATE INDEX IF NOT EXISTS fin_voucher_lines_scope_idx ON fin_voucher_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS fin_voucher_lines_project_id_idx ON fin_voucher_lines(project_id);
-- The maker never approves. The Accounts Manager checks, and the CFO from the limit of the option fin.journal.cfo_limit.
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('FIN_VOUCHER:1','FIN_VOUCHER',1,'[{"code": "ACCMGR", "role": "ACCMGR", "label": "Accounts Manager", "when": {"field": "makerRole", "except": "ACCMGR"}, "reason": "The Accounts Manager made the voucher"}, {"code": "CFO", "role": "CFO", "label": "CFO", "when": {"any": [{"field": "cfo", "equals": true}, {"field": "makerRole", "equals": "ACCMGR"}]}, "reason": "Below the limit of the CFO"}]',1,'2027-01-03','migration','2027-01-03','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/finance/books','Accounts',11,'Books of account','fin.ledger.view','folder','ff.fin.p2320',1,5,'2027-01-03','2027-01-03','migration','migration'),
('/finance/ledger','Accounts',11,'Ledger and trial balance','fin.ledger.view','folder','ff.fin.p2320',1,6,'2027-01-03','2027-01-03','migration','migration'),
('/finance/journals','Accounts',11,'Manual vouchers','fin.journal.view','folder','ff.fin.p2320',1,7,'2027-01-03','2027-01-03','migration','migration') ON CONFLICT DO NOTHING;
