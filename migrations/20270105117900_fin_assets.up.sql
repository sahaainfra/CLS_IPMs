-- Fixed assets and their depreciation (Step 23, ERP-179). The machine stays in the Machine Master; here is its asset, what
-- it cost, where it worked, its wear by the Companies Act, and the block of the Income-tax Act. Every rate and every life
-- is a dated row that changes by a finance change request. `confirmed`=0: a demo value until the accountant confirms it.
CREATE TABLE IF NOT EXISTS fin_asset_classes (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL, name TEXT NOT NULL, effective_from TEXT NOT NULL,
 method TEXT NOT NULL CHECK(method IN ('SLM','WDV')), life_months INTEGER NOT NULL CHECK(life_months BETWEEN 1 AND 1200),
 residual_bp INTEGER NOT NULL CHECK(residual_bp BETWEEN 0 AND 10000), second_shift_bp INTEGER NOT NULL DEFAULT 0 CHECK(second_shift_bp BETWEEN 0 AND 10000),
 asset_account TEXT NOT NULL, wear_account TEXT NOT NULL, cost_account TEXT NOT NULL, tax_block TEXT,
 confirmed INTEGER NOT NULL DEFAULT 0 CHECK(confirmed IN (0,1)), state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','BLOCKED'))
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_asset_classes_key ON fin_asset_classes(company_id,code,effective_from) WHERE deleted_at IS NULL;
CREATE TABLE IF NOT EXISTS fin_tax_blocks (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL, name TEXT NOT NULL, effective_from TEXT NOT NULL,
 rate_bp INTEGER NOT NULL CHECK(rate_bp BETWEEN 1 AND 10000), additional_bp INTEGER NOT NULL DEFAULT 0 CHECK(additional_bp BETWEEN 0 AND 10000),
 -- Used for fewer days than this in the year: this share of the rate.
 short_days INTEGER NOT NULL CHECK(short_days BETWEEN 0 AND 366), short_bp INTEGER NOT NULL CHECK(short_bp BETWEEN 0 AND 10000),
 confirmed INTEGER NOT NULL DEFAULT 0 CHECK(confirmed IN (0,1)), state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','BLOCKED'))
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_tax_blocks_key ON fin_tax_blocks(company_id,code,effective_from) WHERE deleted_at IS NULL;
-- The written down value of a block on the first day of the first year that this register keeps.
CREATE TABLE IF NOT EXISTS fin_tax_openings (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 block TEXT NOT NULL, year INTEGER NOT NULL CHECK(year BETWEEN 2000 AND 2100), amount_paise INTEGER NOT NULL CHECK(amount_paise>=0)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_tax_openings_key ON fin_tax_openings(company_id,block) WHERE deleted_at IS NULL;
CREATE TABLE IF NOT EXISTS fin_assets (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 number TEXT NOT NULL, name TEXT NOT NULL, class_code TEXT NOT NULL, machine_id TEXT REFERENCES plant_machines(id),
 -- A component with a life of its own stands under its asset.
 parent_id TEXT REFERENCES fin_assets(id),
 origin TEXT NOT NULL CHECK(origin IN ('BOOKS','OPENING')), state TEXT NOT NULL DEFAULT 'WAITING' CHECK(state IN ('WAITING','BUILDING','ACTIVE','CLOSED','DROPPED')),
 cost_paise INTEGER NOT NULL CHECK(cost_paise>=0), used_on TEXT,
 -- From the opening balances: the day they count from, the wear before it, and the part of the tax block.
 opening_on TEXT, opening_wear_paise INTEGER NOT NULL DEFAULT 0 CHECK(opening_wear_paise BETWEEN 0 AND cost_paise), tax_opening_paise INTEGER CHECK(tax_opening_paise>=0),
 closed_on TEXT, note TEXT,
 CHECK((origin='OPENING')=(opening_on IS NOT NULL)), CHECK(state NOT IN ('ACTIVE','CLOSED') OR used_on IS NOT NULL), CHECK((state='CLOSED')=(closed_on IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_assets_number_key ON fin_assets(company_id,number);
CREATE UNIQUE INDEX IF NOT EXISTS fin_assets_machine_key ON fin_assets(machine_id) WHERE machine_id IS NOT NULL AND parent_id IS NULL AND state IN ('WAITING','BUILDING','ACTIVE') AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_assets_project ON fin_assets(company_id,project_id,state);
CREATE INDEX IF NOT EXISTS fin_assets_project_id_idx ON fin_assets(project_id);
CREATE INDEX IF NOT EXISTS fin_assets_machine_id_idx ON fin_assets(machine_id);
CREATE INDEX IF NOT EXISTS fin_assets_parent_id_idx ON fin_assets(parent_id);
-- The papers of an asset, each with its approval: new, cost added, put to use, moved, sold or scrapped or lost.
CREATE TABLE IF NOT EXISTS fin_asset_papers (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 number TEXT NOT NULL, asset_id TEXT NOT NULL REFERENCES fin_assets(id), kind TEXT NOT NULL CHECK(kind IN ('NEW','COST','USE','MOVE','OUT')),
 state TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK(state IN ('SUBMITTED','RETURNED','APPROVED','REJECTED','WITHDRAWN')),
 day TEXT NOT NULL, amount_paise INTEGER NOT NULL CHECK(amount_paise>=0), reason TEXT NOT NULL,
 to_project_id TEXT, to_machine_id TEXT REFERENCES plant_machines(id),
 way TEXT CHECK(way IN ('SALE','SCRAP','LOSS')), partner_code TEXT, partner_name TEXT, money_paise INTEGER CHECK(money_paise>=0), gst_code TEXT,
 cgst_paise INTEGER NOT NULL DEFAULT 0, sgst_paise INTEGER NOT NULL DEFAULT 0, igst_paise INTEGER NOT NULL DEFAULT 0,
 -- What the approval of a sale found: the value in the books on the day before.
 book_paise INTEGER, journal_id TEXT REFERENCES fin_journals(id),
 CHECK((kind='OUT')=(way IS NOT NULL AND money_paise IS NOT NULL)), CHECK((kind='MOVE')=(to_project_id IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_asset_papers_number_key ON fin_asset_papers(company_id,number);
CREATE UNIQUE INDEX IF NOT EXISTS fin_asset_papers_open_key ON fin_asset_papers(asset_id) WHERE state IN ('SUBMITTED','RETURNED') AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_asset_papers_asset ON fin_asset_papers(asset_id,state);
CREATE INDEX IF NOT EXISTS fin_asset_papers_project ON fin_asset_papers(company_id,project_id);
CREATE INDEX IF NOT EXISTS fin_asset_papers_project_id_idx ON fin_asset_papers(project_id);
CREATE INDEX IF NOT EXISTS fin_asset_papers_to_machine_id_idx ON fin_asset_papers(to_machine_id);
CREATE INDEX IF NOT EXISTS fin_asset_papers_journal_id_idx ON fin_asset_papers(journal_id);
-- What an asset cost, each amount from one line of the books. A line is taken once.
CREATE TABLE IF NOT EXISTS fin_asset_costs (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 asset_id TEXT NOT NULL REFERENCES fin_assets(id), paper_id TEXT NOT NULL REFERENCES fin_asset_papers(id),
 line_id TEXT NOT NULL REFERENCES fin_journal_lines(id), part TEXT NOT NULL CHECK(part IN ('PRICE','FREIGHT','ERECTION','DUTY','OTHER')),
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_asset_costs_line_key ON fin_asset_costs(line_id,asset_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_asset_costs_company ON fin_asset_costs(company_id,asset_id);
CREATE INDEX IF NOT EXISTS fin_asset_costs_asset_id_idx ON fin_asset_costs(asset_id);
CREATE INDEX IF NOT EXISTS fin_asset_costs_paper_id_idx ON fin_asset_costs(paper_id);
-- Where an asset stands from which day.
CREATE TABLE IF NOT EXISTS fin_asset_places (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 asset_id TEXT NOT NULL REFERENCES fin_assets(id), machine_id TEXT REFERENCES plant_machines(id), from_on TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_asset_places_key ON fin_asset_places(asset_id,from_on) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_asset_places_project ON fin_asset_places(company_id,project_id);
CREATE INDEX IF NOT EXISTS fin_asset_places_project_id_idx ON fin_asset_places(project_id);
CREATE INDEX IF NOT EXISTS fin_asset_places_machine_id_idx ON fin_asset_places(machine_id);
-- The depreciation of a month of the company, confirmed once.
CREATE TABLE IF NOT EXISTS fin_asset_months (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 month TEXT NOT NULL CHECK(month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'), amount_paise INTEGER NOT NULL CHECK(amount_paise>=0),
 -- The person saw that some rates were not confirmed by the accountant.
 open_rates INTEGER NOT NULL DEFAULT 0 CHECK(open_rates IN (0,1)), confirmed_by TEXT NOT NULL REFERENCES iam_users(id), confirmed_on TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_asset_months_key ON fin_asset_months(company_id,month) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_asset_months_confirmed_by_idx ON fin_asset_months(confirmed_by);
CREATE TABLE IF NOT EXISTS fin_asset_wear (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 asset_id TEXT NOT NULL REFERENCES fin_assets(id), month_id TEXT REFERENCES fin_asset_months(id), paper_id TEXT REFERENCES fin_asset_papers(id),
 machine_id TEXT REFERENCES plant_machines(id), from_on TEXT NOT NULL, through_on TEXT NOT NULL, days INTEGER NOT NULL CHECK(days>0),
 second_shifts INTEGER NOT NULL DEFAULT 0, extra_paise INTEGER NOT NULL DEFAULT 0 CHECK(extra_paise>=0), amount_paise INTEGER NOT NULL CHECK(amount_paise>=extra_paise),
 journal_id TEXT REFERENCES fin_journals(id),
 CHECK((month_id IS NULL)<>(paper_id IS NULL)), CHECK(through_on>=from_on),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_asset_wear_key ON fin_asset_wear(asset_id,from_on) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_asset_wear_project ON fin_asset_wear(company_id,project_id,through_on);
CREATE INDEX IF NOT EXISTS fin_asset_wear_project_id_idx ON fin_asset_wear(project_id);
CREATE INDEX IF NOT EXISTS fin_asset_wear_month_id_idx ON fin_asset_wear(month_id);
CREATE INDEX IF NOT EXISTS fin_asset_wear_paper_id_idx ON fin_asset_wear(paper_id);
CREATE INDEX IF NOT EXISTS fin_asset_wear_machine_id_idx ON fin_asset_wear(machine_id);
CREATE INDEX IF NOT EXISTS fin_asset_wear_journal_id_idx ON fin_asset_wear(journal_id);
-- The physical check by the QR tag.
CREATE TABLE IF NOT EXISTS fin_asset_checks (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 asset_id TEXT NOT NULL REFERENCES fin_assets(id), day TEXT NOT NULL, found INTEGER NOT NULL CHECK(found IN (0,1)), note TEXT,
 CHECK(found=1 OR note IS NOT NULL),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS fin_asset_checks_asset ON fin_asset_checks(asset_id,day);
CREATE INDEX IF NOT EXISTS fin_asset_checks_project ON fin_asset_checks(company_id,project_id);
CREATE INDEX IF NOT EXISTS fin_asset_checks_project_id_idx ON fin_asset_checks(project_id);
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('FIN_ASSET:1','FIN_ASSET',1,'[{"code": "ACCMGR", "role": "ACCMGR", "label": "Accounts Manager", "when": {"field": "makerRole", "except": "ACCMGR"}, "reason": "The Accounts Manager made the paper"}, {"code": "CFO", "role": "CFO", "label": "CFO"}]',1,'2027-01-05','migration','2027-01-05','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/finance/assets','Accounts',11,'Fixed assets','fin.asset.view','folder','ff.fin.p2338',1,29,'2027-01-05','2027-01-05','migration','migration') ON CONFLICT DO NOTHING;
