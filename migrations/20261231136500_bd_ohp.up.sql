-- Overheads and contractor's profit of a tender: which tenders a profile is for,
-- from which day, finance cost, lines worked per tender, and taxes as options.
ALTER TABLE ra_ohp_profiles ADD COLUMN discipline TEXT;
ALTER TABLE ra_ohp_profiles ADD COLUMN authority_kind TEXT CHECK(authority_kind IN ('CENTRAL','STATE','MILITARY','RAILWAY','ROADS','CLIENT','OTHER'));
ALTER TABLE ra_ohp_profiles ADD COLUMN bid_type TEXT CHECK(bid_type IN ('ITEM_RATE','PERCENTAGE','LUMP_SUM','EPC','HAM'));
ALTER TABLE ra_ohp_profiles ADD COLUMN client_kind TEXT CHECK(client_kind IN ('CENTRAL_GOVT','STATE_GOVT','PSU','PRIVATE'));
ALTER TABLE ra_ohp_profiles ADD COLUMN value_from_paise INTEGER CHECK(value_from_paise>=0);
ALTER TABLE ra_ohp_profiles ADD COLUMN value_to_paise INTEGER CHECK(value_to_paise>0);
ALTER TABLE ra_ohp_profiles ADD COLUMN effective_from TEXT;
UPDATE ra_ohp_profiles SET effective_from=coalesce(released_on,substr(created_at,1,10));
CREATE INDEX IF NOT EXISTS ra_ohp_profiles_in_force ON ra_ohp_profiles(company_id,state,effective_from);
CREATE UNIQUE INDEX IF NOT EXISTS ra_ohp_profiles_open ON ra_ohp_profiles(company_id,code) WHERE state IN ('DRAFT','SUBMITTED','RETURNED') AND deleted_at IS NULL;
-- The lines again, with finance cost, the basis on the bid value and lines without a fixed percentage.
CREATE TABLE IF NOT EXISTS ra_ohp_lines_365 (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 profile_id TEXT NOT NULL REFERENCES ra_ohp_profiles(id),
 position INTEGER NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('SITE_OVERHEAD','HEAD_OFFICE','FINANCE','PROFIT','WATER','CESS','TAX','CONTINGENCY','INSURANCE','ESCALATION','OTHER')),
 name TEXT NOT NULL,
 basis TEXT NOT NULL CHECK(basis IN ('DIRECT','RUNNING','BID')),
 mode TEXT NOT NULL DEFAULT 'PERCENT' CHECK(mode IN ('PERCENT','WORKED')),
 pct_milli INTEGER CHECK(pct_milli BETWEEN 0 AND 100000),
 workings TEXT,
 note TEXT,
 CHECK(pct_milli IS NOT NULL OR mode='WORKED')
);
INSERT INTO ra_ohp_lines_365(id,company_id,created_at,created_by,updated_at,updated_by,deleted_at,version,profile_id,position,kind,name,basis,pct_milli,note)
 SELECT id,company_id,created_at,created_by,updated_at,updated_by,deleted_at,version,profile_id,position,kind,name,basis,pct_milli,note FROM ra_ohp_lines;
DROP TABLE IF EXISTS ra_ohp_lines;
ALTER TABLE ra_ohp_lines_365 RENAME TO ra_ohp_lines;
CREATE INDEX IF NOT EXISTS ra_ohp_lines_profile ON ra_ohp_lines(profile_id);
CREATE UNIQUE INDEX IF NOT EXISTS ra_ohp_lines_position ON ra_ohp_lines(company_id,profile_id,position) WHERE deleted_at IS NULL;
-- Taxes stand beside a profile. A percentage is there only when a person typed it.
CREATE TABLE IF NOT EXISTS ra_ohp_options (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 profile_id TEXT NOT NULL REFERENCES ra_ohp_profiles(id),
 kind TEXT NOT NULL CHECK(kind IN ('LABOUR_CESS','GST','ROYALTY','LOCAL_LEVY')),
 treatment TEXT NOT NULL DEFAULT 'OPEN' CHECK(treatment IN ('OPEN','IN_RATE','ADDED')),
 pct_milli INTEGER CHECK(pct_milli BETWEEN 0 AND 100000),
 state_code TEXT,
 note TEXT
);
CREATE INDEX IF NOT EXISTS ra_ohp_options_profile ON ra_ohp_options(profile_id);
CREATE UNIQUE INDEX IF NOT EXISTS ra_ohp_options_kind ON ra_ohp_options(company_id,profile_id,kind) WHERE deleted_at IS NULL;
-- What a book uses in its own analysis. For reference only.
CREATE TABLE IF NOT EXISTS bd_ohp_norms (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 book_id TEXT NOT NULL REFERENCES ra_sor_books(id),
 kind TEXT NOT NULL CHECK(kind IN ('SITE_OVERHEAD','HEAD_OFFICE','FINANCE','CONTINGENCY','PROFIT','WATER','OVERHEAD_PROFIT')),
 pct_milli INTEGER NOT NULL CHECK(pct_milli BETWEEN 0 AND 100000),
 page_no TEXT NOT NULL,
 note TEXT
);
CREATE INDEX IF NOT EXISTS bd_ohp_norms_book ON bd_ohp_norms(book_id);
CREATE UNIQUE INDEX IF NOT EXISTS bd_ohp_norms_kind ON bd_ohp_norms(company_id,book_id,kind) WHERE deleted_at IS NULL;
-- Three figures of a closed year from the company's accounts, until the ledger of the head office is here.
CREATE TABLE IF NOT EXISTS bd_ohp_book_years (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 year_code TEXT NOT NULL,
 head_office_paise INTEGER NOT NULL CHECK(head_office_paise>=0),
 tendering_paise INTEGER NOT NULL CHECK(tendering_paise>=0),
 turnover_paise INTEGER NOT NULL CHECK(turnover_paise>0),
 source_note TEXT NOT NULL,
 UNIQUE(company_id,year_code)
);
-- The kinds of project whose analyses read the profile of a discipline.
ALTER TABLE ra_disciplines ADD COLUMN project_types TEXT;
UPDATE ra_disciplines SET project_types='["BUILDING","INDUSTRIAL"]' WHERE company_id IS NULL AND code='CIVIL';
UPDATE ra_disciplines SET project_types='["ROAD","BRIDGE"]' WHERE company_id IS NULL AND code='ROADS';
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.bd.p0852:default:*','ff.bd.p0852','default','*',0,'20261231136500_bd_ohp','2026-12-31','migration','2026-12-31','migration'),
('ff.bd.p0852:environment:development','ff.bd.p0852','environment','development',1,'20261231136500_bd_ohp','2026-12-31','migration','2026-12-31','migration'),
('ff.bd.p0852:environment:test','ff.bd.p0852','environment','test',1,'20261231136500_bd_ohp','2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/bd/settings/overheads-profit','Tenders',17,'Overheads and profit','bd.ohp.view','calculator','ff.bd.p0852',1,85,'2026-12-31','2026-12-31','migration','migration'),
('/bd/settings/overheads-profit/profile','Tenders',17,'Overhead and profit profile','bd.ohp.view','calculator','ff.bd.p0852',0,86,'2026-12-31','2026-12-31','migration','migration') ON CONFLICT DO NOTHING;
