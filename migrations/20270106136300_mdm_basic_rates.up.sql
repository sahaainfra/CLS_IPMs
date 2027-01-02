-- Basic rates by state and city (ERP-363). The rate of a project stays where it is, in
-- the rate library (mdm_catalog, est_rate_sources). Here stand the company's own rates
-- of a city, a state or for everywhere, which the same lookup reads after it. They are
-- released as a sheet of one place, with the approval OWN_RATE.
CREATE TABLE IF NOT EXISTS ra_rate_sheets (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 filed_under TEXT NOT NULL,
 reference TEXT NOT NULL,
 level TEXT NOT NULL CHECK(level IN ('CENTRAL','STATE','CITY')),
 state_code TEXT,
 city TEXT,
 -- The city whose rates were copied here.
 copied_from TEXT,
 note TEXT,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED')),
 CHECK((level='CENTRAL')=(state_code IS NULL) AND (level='CITY')=(city IS NOT NULL)),
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,filed_under) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ra_rate_sheets_place ON ra_rate_sheets(company_id,level,state_code,city COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS ra_rate_sheets_filed_under ON ra_rate_sheets(filed_under,company_id);
CREATE TABLE IF NOT EXISTS ra_resource_rates (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 sheet_id TEXT NOT NULL REFERENCES ra_rate_sheets(id),
 position INTEGER NOT NULL,
 code TEXT NOT NULL,
 name TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('MATERIAL','LABOUR','MACHINERY')),
 unit TEXT NOT NULL,
 rate_paise INTEGER NOT NULL CHECK(rate_paise>0),
 effective_from TEXT NOT NULL,
 basis TEXT NOT NULL CHECK(basis IN ('MARKET_SURVEY','QUOTATION','PURCHASE','WAGE','HIRE','COPIED')),
 source_note TEXT,
 -- A rate at the quarry or the depot: the carriage to the site is not in it.
 at_source INTEGER NOT NULL DEFAULT 0 CHECK(at_source IN (0,1)),
 -- A market survey keeps its three quotations; the chosen one gives the rate.
 quotes_json TEXT,
 -- The same resource in the basic rates of a book, for the comparison only.
 book_item_id TEXT REFERENCES ra_sor_items(id),
 copied_from_id TEXT REFERENCES ra_resource_rates(id),
 CHECK((basis='MARKET_SURVEY')=(quotes_json IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS ra_resource_rates_code ON ra_resource_rates(sheet_id,code) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ra_resource_rates_company ON ra_resource_rates(company_id,code,effective_from);
CREATE INDEX IF NOT EXISTS ra_resource_rates_book_item ON ra_resource_rates(book_item_id);
CREATE INDEX IF NOT EXISTS ra_resource_rates_copied ON ra_resource_rates(copied_from_id);
-- How far a material comes and how high it goes, beyond what its rate includes.
CREATE TABLE IF NOT EXISTS ra_lead_lift (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 filed_under TEXT NOT NULL,
 reference TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('LEAD','LIFT')),
 state_code TEXT NOT NULL,
 city TEXT,
 -- The resource; a lift without one holds for every material in its unit.
 code TEXT,
 name TEXT,
 unit TEXT NOT NULL,
 -- The quantity that the carriage is told for, in thousandths: 100 bricks are 100000.
 per_milli INTEGER NOT NULL DEFAULT 1000 CHECK(per_milli>0),
 source_kind TEXT CHECK(source_kind IN ('QUARRY','DEPOT','PLANT')),
 source_name TEXT,
 lead_m INTEGER CHECK(lead_m>0),
 -- Metres of road for a lead; floors or millimetres of height for a lift.
 included INTEGER NOT NULL CHECK(included>=0),
 included_basis TEXT NOT NULL CHECK(included_basis IN ('BOOK','COMPANY')),
 included_note TEXT,
 slabs_json TEXT,
 lift_basis TEXT CHECK(lift_basis IN ('FLOOR','METRE')),
 lift_paise INTEGER CHECK(lift_paise>0),
 effective_from TEXT NOT NULL,
 note TEXT,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED')),
 CHECK(CASE kind WHEN 'LEAD' THEN code IS NOT NULL AND lead_m IS NOT NULL AND slabs_json IS NOT NULL ELSE lift_basis IS NOT NULL AND lift_paise IS NOT NULL END),
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,filed_under) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ra_lead_lift_place ON ra_lead_lift(company_id,state_code,city COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS ra_lead_lift_filed_under ON ra_lead_lift(filed_under,company_id);
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.mdm.p0652:default:*','ff.mdm.p0652','default','*',0,'20270106136300_mdm_basic_rates','2027-01-06','migration','2027-01-06','migration'),
('ff.mdm.p0652:environment:development','ff.mdm.p0652','environment','development',1,'20270106136300_mdm_basic_rates','2027-01-06','migration','2027-01-06','migration'),
('ff.mdm.p0652:environment:test','ff.mdm.p0652','environment','test',1,'20270106136300_mdm_basic_rates','2027-01-06','migration','2027-01-06','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/admin/rate-library/lead-lift','Estimation',9,'Lead and lift','mdm.analyse.view','folder','ff.mdm.p0652',0,18,'2027-01-06','2027-01-06','migration','migration') ON CONFLICT DO NOTHING;
