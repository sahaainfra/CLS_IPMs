-- Budget against actual and the accruals of a month (Step 23, ERP-182). The budget stays in Step 12 and each cost stays
-- with its module. Here are the run of a month for each project, its lines with their source, the cost that is spread
-- over months, the alert of a budget line and the paper that lets a line go above its budget.
CREATE TABLE IF NOT EXISTS fin_accrual_runs (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 month TEXT NOT NULL CHECK(month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
 state TEXT NOT NULL DEFAULT 'PROPOSED' CHECK(state IN ('PROPOSED','CONFIRMED')),
 run_on TEXT NOT NULL, confirmed_by TEXT, confirmed_on TEXT,
 CHECK((state='CONFIRMED')=(confirmed_on IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_accrual_runs_month_key ON fin_accrual_runs(company_id,project_id,month) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_accrual_runs_project ON fin_accrual_runs(project_id);
-- `posted`: SOURCE when the receipt or the measurement has brought the cost into the books, RUN when the run writes it.
CREATE TABLE IF NOT EXISTS fin_accruals (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 run_id TEXT NOT NULL REFERENCES fin_accrual_runs(id), number TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('RECEIVED','PO_AWAITED','WORK_DONE','SERVICE','EXPENSE','SPREAD')),
 state TEXT NOT NULL DEFAULT 'PROPOSED' CHECK(state IN ('PROPOSED','CONFIRMED','DROPPED')),
 posted TEXT NOT NULL CHECK(posted IN ('SOURCE','RUN')),
 source_type TEXT NOT NULL, source_id TEXT NOT NULL, source_no TEXT NOT NULL, source_on TEXT,
 partner_code TEXT, partner_name TEXT, title TEXT NOT NULL, basis TEXT NOT NULL,
 wbs_code TEXT, cost_code TEXT, commitment_id TEXT,
 quantity_milli INTEGER, unit TEXT, rate_paise INTEGER,
 found_paise INTEGER NOT NULL, amount_paise INTEGER NOT NULL,
 entry TEXT, reason TEXT, changed_by TEXT,
 journal_id TEXT REFERENCES fin_journals(id), confirmed_by TEXT, confirmed_on TEXT,
 CHECK((state='CONFIRMED')=(confirmed_on IS NOT NULL)), CHECK(posted='RUN' OR journal_id IS NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_accruals_number_key ON fin_accruals(company_id,number);
CREATE UNIQUE INDEX IF NOT EXISTS fin_accruals_source_key ON fin_accruals(run_id,kind,source_type,source_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_accruals_project ON fin_accruals(project_id);
CREATE INDEX IF NOT EXISTS fin_accruals_journal_id_idx ON fin_accruals(journal_id);
-- A cost that is paid once and belongs to several months: insurance, guarantee commission, rent in advance.
CREATE TABLE IF NOT EXISTS fin_spreads (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 number TEXT NOT NULL, bill_id TEXT NOT NULL REFERENCES fin_ap_bills(id), nature TEXT NOT NULL CHECK(nature IN ('INSURANCE','GUARANTEE','RENT','OTHER')),
 state TEXT NOT NULL DEFAULT 'PROPOSED' CHECK(state IN ('PROPOSED','CONFIRMED','DROPPED')),
 first_month TEXT NOT NULL CHECK(first_month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'), months INTEGER NOT NULL CHECK(months BETWEEN 2 AND 60),
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0), entry TEXT NOT NULL,
 journal_id TEXT REFERENCES fin_journals(id), confirmed_by TEXT, confirmed_on TEXT,
 CHECK((state='CONFIRMED')=(journal_id IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_spreads_number_key ON fin_spreads(company_id,number);
CREATE UNIQUE INDEX IF NOT EXISTS fin_spreads_bill_key ON fin_spreads(bill_id) WHERE state<>'DROPPED' AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_spreads_project ON fin_spreads(project_id);
CREATE INDEX IF NOT EXISTS fin_spreads_journal_id_idx ON fin_spreads(journal_id);
-- One alert for a budget line, a level and a budget in force.
CREATE TABLE IF NOT EXISTS fin_budget_alerts (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 budget_id TEXT NOT NULL REFERENCES bud_documents(id), wbs_code TEXT NOT NULL, cost_code TEXT NOT NULL, item TEXT NOT NULL DEFAULT '',
 level_bp INTEGER NOT NULL CHECK(level_bp>0), budget_paise INTEGER NOT NULL, committed_paise INTEGER NOT NULL, actual_paise INTEGER NOT NULL,
 cause_no TEXT NOT NULL, cause_on TEXT NOT NULL, told_to TEXT, seen_by TEXT, seen_at TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_budget_alerts_line_key ON fin_budget_alerts(budget_id,wbs_code,cost_code,item,level_bp) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_budget_alerts_scope ON fin_budget_alerts(company_id,project_id,cause_on);
CREATE INDEX IF NOT EXISTS fin_budget_alerts_project ON fin_budget_alerts(project_id);
-- The reason of the Project Manager and the approval of the Project Director for one line above its budget.
CREATE TABLE IF NOT EXISTS fin_budget_releases (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 number TEXT NOT NULL, alert_id TEXT NOT NULL REFERENCES fin_budget_alerts(id), budget_id TEXT NOT NULL REFERENCES bud_documents(id),
 state TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK(state IN ('SUBMITTED','RETURNED','APPROVED','REJECTED','WITHDRAWN')),
 wbs_code TEXT NOT NULL, cost_code TEXT NOT NULL, item TEXT NOT NULL DEFAULT '',
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0), quantity_milli INTEGER NOT NULL DEFAULT 0 CHECK(quantity_milli>=0),
 reason TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_budget_releases_number_key ON fin_budget_releases(company_id,number);
CREATE UNIQUE INDEX IF NOT EXISTS fin_budget_releases_open_key ON fin_budget_releases(alert_id) WHERE state IN ('SUBMITTED','RETURNED') AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_budget_releases_line ON fin_budget_releases(budget_id,wbs_code,cost_code);
CREATE INDEX IF NOT EXISTS fin_budget_releases_project ON fin_budget_releases(project_id);
CREATE INDEX IF NOT EXISTS fin_budget_releases_alert_id_idx ON fin_budget_releases(alert_id);
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('FIN_BUDGET_RELEASE:1','FIN_BUDGET_RELEASE',1,'[{"code": "PD", "role": "PD", "label": "Project Director"}]',1,'2027-01-04','migration','2027-01-04','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/finance/budget-actual','Accounts',11,'Budget and actual','fin.bca.view','folder','ff.fin.p2341',1,28,'2027-01-04','2027-01-04','migration','migration') ON CONFLICT DO NOTHING;
