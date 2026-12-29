-- ERP-355: tenders and rate schedules. The masters of authorities and disciplines, more facts on the
-- schedule books, cost indexes, own rates, overhead and profit profiles, the module bd with its options,
-- leads, tenders, submissions, awards and credentials, the approval steps, flags, roles and one menu row.
-- Money in paise, quantities in thousandths, percentages in thousandths of a per cent.
CREATE TABLE IF NOT EXISTS ra_sor_authorities (
 id TEXT PRIMARY KEY, company_id TEXT REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL, name TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('CENTRAL','STATE','MILITARY','RAILWAY','ROADS','CLIENT','OTHER')),
 state_code TEXT, website_note TEXT, book_kinds TEXT NOT NULL DEFAULT '["SOR"]', partner_id TEXT REFERENCES mdm_catalog(id),
 position INTEGER NOT NULL DEFAULT 100
);
CREATE UNIQUE INDEX IF NOT EXISTS ra_sor_authorities_code ON ra_sor_authorities(coalesce(company_id,''),code);
CREATE INDEX IF NOT EXISTS ra_sor_authorities_company ON ra_sor_authorities(company_id);
CREATE INDEX IF NOT EXISTS ra_sor_authorities_partner ON ra_sor_authorities(partner_id);
CREATE TABLE IF NOT EXISTS ra_disciplines (
 id TEXT PRIMARY KEY, company_id TEXT REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL, name TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 100
);
CREATE UNIQUE INDEX IF NOT EXISTS ra_disciplines_code ON ra_disciplines(coalesce(company_id,''),code);
CREATE INDEX IF NOT EXISTS ra_disciplines_company ON ra_disciplines(company_id);
-- A row without a company is the start list of every company. A company's own row with the same code stands over it.
INSERT INTO ra_sor_authorities(id,code,name,kind,state_code,book_kinds,position,created_at,created_by,updated_at,updated_by) VALUES
('CPWD','CPWD','Central Public Works Department (CPWD)','CENTRAL',NULL,'["SOR","DATA_BOOK","BASIC_RATES"]',1,'2026-12-30','migration','2026-12-30','migration'),
('MORTH','MORTH','Ministry of Road Transport and Highways (MoRTH)','ROADS',NULL,'["DATA_BOOK"]',2,'2026-12-30','migration','2026-12-30','migration'),
('MES','MES','Military Engineer Services (MES)','MILITARY',NULL,'["SSR"]',3,'2026-12-30','migration','2026-12-30','migration'),
('STATE-PWD-MP','STATE-PWD-MP','Madhya Pradesh Public Works Department','STATE','MP','["SOR"]',4,'2026-12-30','migration','2026-12-30','migration'),
('STATE-RB-AP','STATE-RB-AP','Andhra Pradesh Roads and Buildings Department','STATE','AP','["SSR","BASIC_RATES"]',5,'2026-12-30','migration','2026-12-30','migration'),
('STATE-RB-TS','STATE-RB-TS','Telangana Roads and Buildings Department','STATE','TS','["SSR","BASIC_RATES"]',6,'2026-12-30','migration','2026-12-30','migration'),
('STATE-PWD-TS','STATE-PWD-TS','Telangana Public Works Department','STATE','TS','["SOR"]',7,'2026-12-30','migration','2026-12-30','migration'),
('STATE-PWD-AP','STATE-PWD-AP','Andhra Pradesh Public Works Department','STATE','AP','["SOR"]',8,'2026-12-30','migration','2026-12-30','migration') ON CONFLICT DO NOTHING;
INSERT INTO ra_disciplines(id,code,name,position,created_at,created_by,updated_at,updated_by) VALUES
('CIVIL','CIVIL','Civil and building works',1,'2026-12-30','migration','2026-12-30','migration'),
('ELECTRICAL','ELECTRICAL','Electrical and mechanical',2,'2026-12-30','migration','2026-12-30','migration'),
('HORTICULTURE','HORTICULTURE','Horticulture and landscape',3,'2026-12-30','migration','2026-12-30','migration'),
('ROADS','ROADS','Roads, highways and bridges',4,'2026-12-30','migration','2026-12-30','migration') ON CONFLICT DO NOTHING;
-- More facts of a schedule book. The older fixed list of publishers moves to its own column and stays as it was;
-- a new book writes OTHER there and points to its authority.
ALTER TABLE ra_sor_books ADD COLUMN authority TEXT NOT NULL DEFAULT 'OTHER' CHECK(authority IN ('CPWD','STATE_PWD','CLIENT','OTHER'));
ALTER TABLE ra_sor_books ADD COLUMN company_wide INTEGER NOT NULL DEFAULT 0 CHECK(company_wide IN (0,1));
ALTER TABLE ra_sor_books ADD COLUMN base_place TEXT;
ALTER TABLE ra_sor_books ADD COLUMN source_note TEXT;
ALTER TABLE ra_sor_books ADD COLUMN file_id TEXT REFERENCES core_files(id);
CREATE INDEX IF NOT EXISTS ra_sor_books_file ON ra_sor_books(file_id);
CREATE UNIQUE INDEX IF NOT EXISTS ra_sor_books_company_wide ON ra_sor_books(company_id,code,year_label) WHERE company_wide=1 AND deleted_at IS NULL;
UPDATE ra_sor_books SET authority=CASE book_kind WHEN 'CPWD DSR' THEN 'CPWD' WHEN 'State PWD' THEN 'STATE_PWD' WHEN 'Client SOR' THEN 'CLIENT' ELSE 'OTHER' END;
-- A publisher that was typed in and is not in the start list becomes an authority of its company.
INSERT INTO ra_sor_authorities(id,company_id,code,name,kind,state_code,book_kinds,created_at,created_by,updated_at,updated_by)
 SELECT DISTINCT b.company_id||':'||b.authority_id,b.company_id,upper(replace(b.authority_id,' ','-')),b.authority_id,
 CASE b.authority WHEN 'CPWD' THEN 'CENTRAL' WHEN 'STATE_PWD' THEN 'STATE' WHEN 'CLIENT' THEN 'CLIENT' ELSE 'OTHER' END,NULL,'["SOR"]','2026-12-30','migration','2026-12-30','migration'
 FROM ra_sor_books b WHERE b.authority_id NOT IN ('CPWD','Telangana PWD','Andhra Pradesh PWD') ON CONFLICT DO NOTHING;
UPDATE ra_sor_books SET authority_id=CASE authority_id WHEN 'CPWD' THEN 'CPWD' WHEN 'Telangana PWD' THEN 'STATE-PWD-TS' WHEN 'Andhra Pradesh PWD' THEN 'STATE-PWD-AP' ELSE company_id||':'||authority_id END;
UPDATE ra_sor_books SET discipline=CASE discipline WHEN 'Civil' THEN 'CIVIL' WHEN 'Electrical' THEN 'ELECTRICAL' WHEN 'Horticulture' THEN 'HORTICULTURE' WHEN 'Roads and highways' THEN 'ROADS' ELSE discipline END,
 book_kind=CASE book_kind WHEN 'CPWD DSR' THEN 'SOR' WHEN 'State PWD' THEN 'SOR' WHEN 'Client SOR' THEN 'CLIENT_SOR' ELSE book_kind END;
CREATE TABLE IF NOT EXISTS ra_cost_indexes (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 authority_id TEXT NOT NULL REFERENCES ra_sor_authorities(id),
 book_code TEXT NOT NULL,
 year_label TEXT NOT NULL,
 place TEXT NOT NULL,
 state_code TEXT,
 index_milli INTEGER NOT NULL CHECK(index_milli>0),
 effective_from TEXT NOT NULL,
 effective_to TEXT,
 source_note TEXT,
 file_id TEXT REFERENCES core_files(id),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED','SUPERSEDED')),
 UNIQUE(company_id,authority_id,book_code,year_label,place,effective_from)
);
CREATE INDEX IF NOT EXISTS ra_cost_indexes_authority ON ra_cost_indexes(authority_id);
CREATE INDEX IF NOT EXISTS ra_cost_indexes_file ON ra_cost_indexes(file_id);
CREATE TABLE IF NOT EXISTS ra_own_rates (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 filed_under TEXT NOT NULL,
 reference TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
 level TEXT NOT NULL CHECK(level IN ('CENTRAL','STATE','CITY')),
 state_code TEXT,
 city TEXT,
 discipline TEXT NOT NULL,
 description TEXT NOT NULL,
 unit TEXT NOT NULL,
 rate_paise INTEGER NOT NULL CHECK(rate_paise>0),
 sor_item_id TEXT REFERENCES ra_sor_items(id),
 analysis_id TEXT REFERENCES est_documents(id),
 effective_from TEXT NOT NULL,
 effective_to TEXT,
 source_note TEXT,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED','SUPERSEDED')),
 UNIQUE(company_id,reference,revision),
 FOREIGN KEY(company_id,filed_under) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ra_own_rates_sor_item ON ra_own_rates(sor_item_id);
CREATE INDEX IF NOT EXISTS ra_own_rates_analysis ON ra_own_rates(analysis_id);
CREATE INDEX IF NOT EXISTS ra_own_rates_filed_under ON ra_own_rates(filed_under);
CREATE TABLE IF NOT EXISTS ra_ohp_profiles (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 filed_under TEXT NOT NULL,
 code TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
 name TEXT NOT NULL,
 used_for TEXT NOT NULL,
 reason TEXT NOT NULL,
 source_note TEXT,
 released_on TEXT,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED','SUPERSEDED')),
 UNIQUE(company_id,code,revision),
 FOREIGN KEY(company_id,filed_under) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ra_ohp_profiles_filed_under ON ra_ohp_profiles(filed_under);
CREATE TABLE IF NOT EXISTS ra_ohp_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 profile_id TEXT NOT NULL REFERENCES ra_ohp_profiles(id),
 position INTEGER NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('SITE_OVERHEAD','HEAD_OFFICE','PROFIT','WATER','CESS','TAX','CONTINGENCY','INSURANCE','ESCALATION','OTHER')),
 name TEXT NOT NULL,
 basis TEXT NOT NULL CHECK(basis IN ('DIRECT','RUNNING')),
 pct_milli INTEGER NOT NULL CHECK(pct_milli BETWEEN 0 AND 100000),
 note TEXT,
 UNIQUE(company_id,profile_id,position)
);
CREATE INDEX IF NOT EXISTS ra_ohp_lines_profile ON ra_ohp_lines(profile_id);
CREATE TABLE IF NOT EXISTS bd_changes (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 filed_under TEXT NOT NULL,
 reference TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('OPTION','AUTHORITY','DISCIPLINE')),
 record_key TEXT NOT NULL,
 old_value TEXT,
 new_value TEXT NOT NULL,
 reason TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK(state IN ('SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED')),
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,filed_under) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bd_changes_filed_under ON bd_changes(filed_under);
CREATE TABLE IF NOT EXISTS bd_options (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 key TEXT NOT NULL,
 value TEXT NOT NULL,
 reason TEXT NOT NULL,
 change_id TEXT NOT NULL REFERENCES bd_changes(id),
 UNIQUE(company_id,key)
);
CREATE INDEX IF NOT EXISTS bd_options_change ON bd_options(change_id);
CREATE TABLE IF NOT EXISTS bd_leads (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 filed_under TEXT NOT NULL,
 reference TEXT NOT NULL,
 title TEXT NOT NULL,
 client_id TEXT REFERENCES mdm_catalog(id),
 client_name TEXT,
 source TEXT NOT NULL CHECK(source IN ('NETWORK','PORTAL','ADVERTISEMENT','REFERRAL','EXISTING_CLIENT','OTHER')),
 location TEXT,
 state_code TEXT,
 discipline TEXT,
 estimate_paise INTEGER CHECK(estimate_paise>=0),
 owner_id TEXT NOT NULL REFERENCES iam_users(id),
 next_on TEXT,
 lost_reason TEXT,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED','CONVERTED','LOST')),
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,filed_under) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bd_leads_client ON bd_leads(client_id);
CREATE INDEX IF NOT EXISTS bd_leads_owner ON bd_leads(owner_id);
CREATE INDEX IF NOT EXISTS bd_leads_filed_under ON bd_leads(filed_under);
CREATE TABLE IF NOT EXISTS bd_opportunities (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 filed_under TEXT NOT NULL,
 reference TEXT NOT NULL,
 lead_id TEXT REFERENCES bd_leads(id),
 title TEXT NOT NULL,
 client_id TEXT REFERENCES mdm_catalog(id),
 client_name TEXT,
 kind TEXT NOT NULL CHECK(kind IN ('TENDER','DIRECT')),
 location TEXT,
 state_code TEXT,
 discipline TEXT,
 value_paise INTEGER CHECK(value_paise>=0),
 chance_pct INTEGER CHECK(chance_pct BETWEEN 0 AND 100),
 expected_on TEXT,
 stage TEXT NOT NULL CHECK(stage IN ('IDENTIFIED','QUALIFIED','PROPOSAL','NEGOTIATION','WON','LOST')),
 owner_id TEXT NOT NULL REFERENCES iam_users(id),
 lost_reason TEXT,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED')),
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,filed_under) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bd_opportunities_lead ON bd_opportunities(lead_id);
CREATE INDEX IF NOT EXISTS bd_opportunities_client ON bd_opportunities(client_id);
CREATE INDEX IF NOT EXISTS bd_opportunities_owner ON bd_opportunities(owner_id);
CREATE INDEX IF NOT EXISTS bd_opportunities_filed_under ON bd_opportunities(filed_under);
CREATE TABLE IF NOT EXISTS bd_contacts (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 client_id TEXT NOT NULL REFERENCES mdm_catalog(id),
 name TEXT NOT NULL,
 designation TEXT,
 phone TEXT,
 email TEXT,
 is_main INTEGER NOT NULL DEFAULT 0 CHECK(is_main IN (0,1)),
 note TEXT
);
CREATE INDEX IF NOT EXISTS bd_contacts_company ON bd_contacts(company_id);
CREATE INDEX IF NOT EXISTS bd_contacts_client ON bd_contacts(client_id);
CREATE TABLE IF NOT EXISTS bd_stage_log (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 entity TEXT NOT NULL CHECK(entity IN ('LEAD','OPPORTUNITY','TENDER')),
 record_id TEXT NOT NULL,
 from_stage TEXT,
 to_stage TEXT NOT NULL,
 reason TEXT
);
CREATE INDEX IF NOT EXISTS bd_stage_log_company ON bd_stage_log(company_id);
CREATE INDEX IF NOT EXISTS bd_stage_log_record ON bd_stage_log(record_id);
CREATE TABLE IF NOT EXISTS bd_amendments (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 entity TEXT NOT NULL CHECK(entity IN ('LEAD','OPPORTUNITY')),
 record_id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>0),
 changes TEXT NOT NULL,
 reason TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED')),
 UNIQUE(company_id,entity,record_id,revision)
);
CREATE INDEX IF NOT EXISTS bd_amendments_record ON bd_amendments(record_id);
CREATE TABLE IF NOT EXISTS tdr_tenders (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 filed_under TEXT NOT NULL,
 reference TEXT NOT NULL,
 nit_no TEXT,
 portal TEXT NOT NULL CHECK(portal IN ('CPPP','GEM','STATE_PORTAL','CLIENT_SITE','OTHER')),
 name_of_work TEXT NOT NULL,
 opportunity_id TEXT REFERENCES bd_opportunities(id),
 client_id TEXT REFERENCES mdm_catalog(id),
 client_name TEXT,
 location TEXT,
 region TEXT,
 state_code TEXT,
 bid_type TEXT NOT NULL CHECK(bid_type IN ('ITEM_RATE','PERCENTAGE','LUMP_SUM','EPC','HAM')),
 disciplines TEXT NOT NULL DEFAULT '[]',
 estimated_paise INTEGER CHECK(estimated_paise>=0),
 emd_paise INTEGER CHECK(emd_paise>=0),
 fee_paise INTEGER CHECK(fee_paise>=0),
 period_months INTEGER CHECK(period_months>0),
 published_on TEXT,
 prebid_at TEXT,
 queries_until TEXT,
 submission_at TEXT,
 opening_at TEXT,
 validity_days INTEGER CHECK(validity_days>0),
 capacity_needed_paise INTEGER CHECK(capacity_needed_paise>=0),
 capacity_paise INTEGER,
 bid_cost_budget_paise INTEGER CHECK(bid_cost_budget_paise>=0),
 schedule_book_id TEXT REFERENCES ra_sor_books(id),
 cost_index_id TEXT REFERENCES ra_cost_indexes(id),
 owner_id TEXT NOT NULL REFERENCES iam_users(id),
 stage TEXT NOT NULL DEFAULT 'OPEN' CHECK(stage IN ('OPEN','GO_NO_GO','COSTING','IN_APPROVAL','READY','SUBMITTED','OPENED','WON','LOST','CANCELLED')),
 note TEXT,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED')),
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,filed_under) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS tdr_tenders_opportunity ON tdr_tenders(opportunity_id);
CREATE INDEX IF NOT EXISTS tdr_tenders_client ON tdr_tenders(client_id);
CREATE INDEX IF NOT EXISTS tdr_tenders_schedule_book ON tdr_tenders(schedule_book_id);
CREATE INDEX IF NOT EXISTS tdr_tenders_cost_index ON tdr_tenders(cost_index_id);
CREATE INDEX IF NOT EXISTS tdr_tenders_owner ON tdr_tenders(owner_id);
CREATE INDEX IF NOT EXISTS tdr_tenders_filed_under ON tdr_tenders(filed_under);
CREATE TABLE IF NOT EXISTS bd_interactions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 lead_id TEXT REFERENCES bd_leads(id),
 opportunity_id TEXT REFERENCES bd_opportunities(id),
 tender_id TEXT REFERENCES tdr_tenders(id),
 contact_id TEXT REFERENCES bd_contacts(id),
 kind TEXT NOT NULL CHECK(kind IN ('CALL','MEETING','VISIT','EMAIL','OTHER')),
 held_at TEXT NOT NULL,
 summary TEXT NOT NULL,
 next_step TEXT,
 next_on TEXT
);
CREATE INDEX IF NOT EXISTS bd_interactions_company ON bd_interactions(company_id);
CREATE INDEX IF NOT EXISTS bd_interactions_lead ON bd_interactions(lead_id);
CREATE INDEX IF NOT EXISTS bd_interactions_opportunity ON bd_interactions(opportunity_id);
CREATE INDEX IF NOT EXISTS bd_interactions_tender ON bd_interactions(tender_id);
CREATE INDEX IF NOT EXISTS bd_interactions_contact ON bd_interactions(contact_id);
CREATE TABLE IF NOT EXISTS tdr_team (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 tender_id TEXT NOT NULL REFERENCES tdr_tenders(id),
 user_id TEXT NOT NULL REFERENCES iam_users(id),
 duty TEXT,
 UNIQUE(company_id,tender_id,user_id)
);
CREATE INDEX IF NOT EXISTS tdr_team_tender ON tdr_team(tender_id);
CREATE INDEX IF NOT EXISTS tdr_team_user ON tdr_team(user_id);
CREATE TABLE IF NOT EXISTS tdr_team_tasks (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 tender_id TEXT NOT NULL REFERENCES tdr_tenders(id),
 title TEXT NOT NULL,
 assignee_id TEXT NOT NULL REFERENCES iam_users(id),
 due_at TEXT,
 done_at TEXT,
 note TEXT
);
CREATE INDEX IF NOT EXISTS tdr_team_tasks_company ON tdr_team_tasks(company_id);
CREATE INDEX IF NOT EXISTS tdr_team_tasks_tender ON tdr_team_tasks(tender_id);
CREATE INDEX IF NOT EXISTS tdr_team_tasks_assignee ON tdr_team_tasks(assignee_id);
CREATE TABLE IF NOT EXISTS tdr_credentials (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 filed_under TEXT NOT NULL,
 reference TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('COMPLETED_WORK','TURNOVER','REGISTRATION','CERTIFICATE','SOLVENCY','OTHER')),
 title TEXT NOT NULL,
 issuer TEXT,
 client_name TEXT,
 value_paise INTEGER CHECK(value_paise>=0),
 issued_on TEXT,
 expires_on TEXT,
 works_project TEXT,
 file_id TEXT REFERENCES core_files(id),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED','EXPIRED')),
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,filed_under) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS tdr_credentials_file ON tdr_credentials(file_id);
CREATE INDEX IF NOT EXISTS tdr_credentials_filed_under ON tdr_credentials(filed_under);
CREATE TABLE IF NOT EXISTS tdr_eligibility (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 tender_id TEXT NOT NULL REFERENCES tdr_tenders(id),
 position INTEGER NOT NULL,
 criterion TEXT NOT NULL,
 requirement TEXT NOT NULL,
 required_paise INTEGER CHECK(required_paise>=0),
 ours TEXT,
 ours_paise INTEGER CHECK(ours_paise>=0),
 met TEXT NOT NULL DEFAULT 'CHECK' CHECK(met IN ('YES','NO','CHECK')),
 credential_id TEXT REFERENCES tdr_credentials(id),
 nit_page TEXT,
 UNIQUE(company_id,tender_id,position)
);
CREATE INDEX IF NOT EXISTS tdr_eligibility_tender ON tdr_eligibility(tender_id);
CREATE INDEX IF NOT EXISTS tdr_eligibility_credential ON tdr_eligibility(credential_id);
CREATE TABLE IF NOT EXISTS tdr_tender_credentials (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 tender_id TEXT NOT NULL REFERENCES tdr_tenders(id),
 credential_id TEXT NOT NULL REFERENCES tdr_credentials(id),
 used_for TEXT,
 UNIQUE(company_id,tender_id,credential_id)
);
CREATE INDEX IF NOT EXISTS tdr_tender_credentials_tender ON tdr_tender_credentials(tender_id);
CREATE INDEX IF NOT EXISTS tdr_tender_credentials_credential ON tdr_tender_credentials(credential_id);
CREATE TABLE IF NOT EXISTS tdr_bid_decisions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 tender_id TEXT NOT NULL REFERENCES tdr_tenders(id),
 reference TEXT NOT NULL,
 decision TEXT NOT NULL CHECK(decision IN ('GO','NO_GO')),
 reasons TEXT NOT NULL,
 risks TEXT,
 bid_cost_budget_paise INTEGER CHECK(bid_cost_budget_paise>=0),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED')),
 UNIQUE(company_id,reference)
);
CREATE INDEX IF NOT EXISTS tdr_bid_decisions_tender ON tdr_bid_decisions(tender_id);
CREATE TABLE IF NOT EXISTS tdr_addenda (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 tender_id TEXT NOT NULL REFERENCES tdr_tenders(id),
 number TEXT NOT NULL,
 issued_on TEXT NOT NULL,
 title TEXT NOT NULL,
 summary TEXT,
 impact TEXT NOT NULL DEFAULT '{}',
 file_id TEXT REFERENCES core_files(id),
 UNIQUE(company_id,tender_id,number)
);
CREATE INDEX IF NOT EXISTS tdr_addenda_tender ON tdr_addenda(tender_id);
CREATE INDEX IF NOT EXISTS tdr_addenda_file ON tdr_addenda(file_id);
CREATE TABLE IF NOT EXISTS tdr_queries (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 tender_id TEXT NOT NULL REFERENCES tdr_tenders(id),
 number INTEGER NOT NULL CHECK(number>0),
 clause TEXT,
 question TEXT NOT NULL,
 asked_on TEXT,
 answer TEXT,
 answered_on TEXT,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SENT','ANSWERED','CLOSED')),
 UNIQUE(company_id,tender_id,number)
);
CREATE INDEX IF NOT EXISTS tdr_queries_tender ON tdr_queries(tender_id);
CREATE TABLE IF NOT EXISTS tdr_date_log (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 tender_id TEXT NOT NULL REFERENCES tdr_tenders(id),
 field TEXT NOT NULL,
 old_value TEXT,
 new_value TEXT,
 addendum_id TEXT REFERENCES tdr_addenda(id),
 reason TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS tdr_date_log_company ON tdr_date_log(company_id);
CREATE INDEX IF NOT EXISTS tdr_date_log_tender ON tdr_date_log(tender_id);
CREATE INDEX IF NOT EXISTS tdr_date_log_addendum ON tdr_date_log(addendum_id);
CREATE TABLE IF NOT EXISTS tdr_amendments (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 tender_id TEXT NOT NULL REFERENCES tdr_tenders(id),
 revision INTEGER NOT NULL CHECK(revision>0),
 changes TEXT NOT NULL,
 reason TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED')),
 UNIQUE(company_id,tender_id,revision)
);
CREATE INDEX IF NOT EXISTS tdr_amendments_tender ON tdr_amendments(tender_id);
CREATE TABLE IF NOT EXISTS tdr_emd (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 tender_id TEXT NOT NULL REFERENCES tdr_tenders(id),
 reference TEXT NOT NULL,
 form TEXT NOT NULL CHECK(form IN ('DEMAND_DRAFT','BANK_GUARANTEE','FIXED_DEPOSIT','ONLINE','EXEMPT')),
 amount_paise INTEGER NOT NULL CHECK(amount_paise>=0),
 bank TEXT,
 instrument_no TEXT,
 issued_on TEXT,
 valid_to TEXT,
 outcome TEXT CHECK(outcome IN ('HELD','REFUNDED','FORFEITED','TO_SECURITY')),
 outcome_on TEXT,
 file_id TEXT REFERENCES core_files(id),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED')),
 UNIQUE(company_id,reference)
);
CREATE INDEX IF NOT EXISTS tdr_emd_tender ON tdr_emd(tender_id);
CREATE INDEX IF NOT EXISTS tdr_emd_file ON tdr_emd(file_id);
CREATE TABLE IF NOT EXISTS tdr_submissions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 tender_id TEXT NOT NULL REFERENCES tdr_tenders(id),
 reference TEXT NOT NULL,
 envelope TEXT NOT NULL CHECK(envelope IN ('TECHNICAL','FINANCIAL','BOTH')),
 quote_paise INTEGER CHECK(quote_paise>=0),
 quote_pct_milli INTEGER,
 submitted_at TEXT,
 portal_receipt TEXT,
 file_id TEXT REFERENCES core_files(id),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED')),
 UNIQUE(company_id,reference)
);
CREATE INDEX IF NOT EXISTS tdr_submissions_tender ON tdr_submissions(tender_id);
CREATE INDEX IF NOT EXISTS tdr_submissions_file ON tdr_submissions(file_id);
CREATE TABLE IF NOT EXISTS tdr_competitors (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL,
 name TEXT NOT NULL,
 note TEXT,
 UNIQUE(company_id,code)
);
CREATE TABLE IF NOT EXISTS tdr_bid_results (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 tender_id TEXT NOT NULL REFERENCES tdr_tenders(id),
 competitor_id TEXT REFERENCES tdr_competitors(id),
 ours INTEGER NOT NULL DEFAULT 0 CHECK(ours IN (0,1)),
 quote_paise INTEGER CHECK(quote_paise>=0),
 quote_pct_milli INTEGER,
 rank INTEGER CHECK(rank>0),
 technical TEXT NOT NULL DEFAULT 'WAITING' CHECK(technical IN ('PASSED','FAILED','WAITING')),
 source_note TEXT,
 UNIQUE(company_id,tender_id,competitor_id)
);
CREATE INDEX IF NOT EXISTS tdr_bid_results_tender ON tdr_bid_results(tender_id);
CREATE INDEX IF NOT EXISTS tdr_bid_results_competitor ON tdr_bid_results(competitor_id);
CREATE TABLE IF NOT EXISTS tdr_negotiations (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 tender_id TEXT NOT NULL REFERENCES tdr_tenders(id),
 round INTEGER NOT NULL CHECK(round>0),
 held_on TEXT NOT NULL,
 offer_paise INTEGER CHECK(offer_paise>=0),
 note TEXT,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED')),
 UNIQUE(company_id,tender_id,round)
);
CREATE INDEX IF NOT EXISTS tdr_negotiations_tender ON tdr_negotiations(tender_id);
CREATE TABLE IF NOT EXISTS tdr_awards (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 tender_id TEXT NOT NULL REFERENCES tdr_tenders(id),
 reference TEXT NOT NULL,
 loa_no TEXT,
 loa_on TEXT,
 value_paise INTEGER CHECK(value_paise>=0),
 security_paise INTEGER CHECK(security_paise>=0),
 accept_by TEXT,
 won_project TEXT,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED')),
 UNIQUE(company_id,reference)
);
CREATE INDEX IF NOT EXISTS tdr_awards_tender ON tdr_awards(tender_id);
CREATE UNIQUE INDEX IF NOT EXISTS bd_changes_open ON bd_changes(company_id,kind,record_key) WHERE state IN ('SUBMITTED','RETURNED') AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS tdr_tenders_stage ON tdr_tenders(company_id,stage,submission_at);
INSERT INTO iam_roles(id,designation,scope,created_at,created_by,updated_at,updated_by) VALUES
('ESTMGR','Estimation Manager','standard','2026-12-30','migration','2026-12-30','migration'),
('TDRMGR','Tender Manager','standard','2026-12-30','migration','2026-12-30','migration'),
('TDREX','Tender Executive','standard','2026-12-30','migration','2026-12-30','migration'),
('MD','Managing Director','standard','2026-12-30','migration','2026-12-30','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.bd.p0801:default:*','ff.bd.p0801','default','*',0,'20261230210000_bd_foundation','2026-12-30','migration','2026-12-30','migration'),
('ff.bd.p0801:environment:development','ff.bd.p0801','environment','development',1,'20261230210000_bd_foundation','2026-12-30','migration','2026-12-30','migration'),
('ff.bd.p0801:environment:test','ff.bd.p0801','environment','test',1,'20261230210000_bd_foundation','2026-12-30','migration','2026-12-30','migration'),
('ff.bd.p0802:default:*','ff.bd.p0802','default','*',0,'20261230210000_bd_foundation','2026-12-30','migration','2026-12-30','migration'),
('ff.bd.p0802:environment:development','ff.bd.p0802','environment','development',1,'20261230210000_bd_foundation','2026-12-30','migration','2026-12-30','migration'),
('ff.bd.p0802:environment:test','ff.bd.p0802','environment','test',1,'20261230210000_bd_foundation','2026-12-30','migration','2026-12-30','migration'),
('ff.bd.p0803:default:*','ff.bd.p0803','default','*',0,'20261230210000_bd_foundation','2026-12-30','migration','2026-12-30','migration'),
('ff.bd.p0803:environment:development','ff.bd.p0803','environment','development',1,'20261230210000_bd_foundation','2026-12-30','migration','2026-12-30','migration'),
('ff.bd.p0803:environment:test','ff.bd.p0803','environment','test',1,'20261230210000_bd_foundation','2026-12-30','migration','2026-12-30','migration'),
('ff.bd.p0850:default:*','ff.bd.p0850','default','*',0,'20261230210000_bd_foundation','2026-12-30','migration','2026-12-30','migration'),
('ff.bd.p0850:environment:development','ff.bd.p0850','environment','development',1,'20261230210000_bd_foundation','2026-12-30','migration','2026-12-30','migration'),
('ff.bd.p0850:environment:test','ff.bd.p0850','environment','test',1,'20261230210000_bd_foundation','2026-12-30','migration','2026-12-30','migration') ON CONFLICT DO NOTHING;
-- The approval steps as data. Amounts by tender value are for the company to set in the matrix; none is given here.
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('SOR_EDITION:1','SOR_EDITION',1,'[{"code":"ESTMGR","role":"ESTMGR","label":"Estimation Manager","when":{"field":"makerRole","except":"ESTMGR"},"reason":"maker is the Estimation Manager"},{"code":"COMMGR","role":"COMMGR","label":"Commercial Manager"},{"code":"DIR","role":"DIR","label":"Director","when":{"field":"firstOfKind","equals":true},"reason":"The authority and the discipline are not new"}]',1,'2026-12-30','migration','2026-12-30','migration'),
('OWN_RATE:1','OWN_RATE',1,'[{"code":"ESTMGR","role":"ESTMGR","label":"Estimation Manager","when":{"field":"makerRole","except":"ESTMGR"},"reason":"maker is the Estimation Manager"},{"code":"COMMGR","role":"COMMGR","label":"Commercial Manager","when":{"field":"commercial","equals":true},"reason":"Not a central rate"}]',1,'2026-12-30','migration','2026-12-30','migration'),
('OH_PROFIT_PROFILE:1','OH_PROFIT_PROFILE',1,'[{"code":"CFO","role":"CFO","label":"CFO"},{"code":"DIR","role":"DIR","label":"Director"}]',1,'2026-12-30','migration','2026-12-30','migration'),
('TENDER_COSTING:1','TENDER_COSTING',1,'[{"code":"TDRMGR","role":"TDRMGR","label":"Tender Manager","when":{"field":"makerRole","except":"TDRMGR"},"reason":"maker is the Tender Manager"},{"code":"COMMGR","role":"COMMGR","label":"Commercial Manager"},{"code":"DIR","role":"DIR","label":"Director"},{"code":"MD","role":"MD","label":"Managing Director","when":{"field":"belowCost","equals":true},"reason":"The quote is not below the cost with overheads"}]',1,'2026-12-30','migration','2026-12-30','migration'),
('TENDER_REQUIREMENTS:1','TENDER_REQUIREMENTS',1,'[{"code":"TDRMGR","role":"TDRMGR","label":"Tender Manager","when":{"field":"makerRole","except":"TDRMGR"},"reason":"maker is the Tender Manager"},{"code":"COMMGR","role":"COMMGR","label":"Commercial Manager","when":{"field":"makerRole","equals":"TDRMGR"},"reason":"The Tender Manager checks it"}]',1,'2026-12-30','migration','2026-12-30','migration'),
('TDR_TENDER:1','TDR_TENDER',1,'[{"code":"TDRMGR","role":"TDRMGR","label":"Tender Manager","when":{"field":"makerRole","except":"TDRMGR"},"reason":"maker is the Tender Manager"},{"code":"COMMGR","role":"COMMGR","label":"Commercial Manager","when":{"field":"makerRole","equals":"TDRMGR"},"reason":"The Tender Manager checks it"}]',1,'2026-12-30','migration','2026-12-30','migration'),
('TDR_BID_DECISION:1','TDR_BID_DECISION',1,'[{"code":"COMMGR","role":"COMMGR","label":"Commercial Manager","when":{"field":"makerRole","except":"COMMGR"},"reason":"maker is the Commercial Manager"},{"code":"DIR","role":"DIR","label":"Director"}]',1,'2026-12-30','migration','2026-12-30','migration'),
('TDR_SUBMISSION:1','TDR_SUBMISSION',1,'[{"code":"TDRMGR","role":"TDRMGR","label":"Tender Manager","when":{"field":"makerRole","except":"TDRMGR"},"reason":"maker is the Tender Manager"},{"code":"COMMGR","role":"COMMGR","label":"Commercial Manager"},{"code":"DIR","role":"DIR","label":"Director"}]',1,'2026-12-30','migration','2026-12-30','migration'),
('TDR_EMD:1','TDR_EMD',1,'[{"code":"COMMGR","role":"COMMGR","label":"Commercial Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance"},{"code":"DIR","role":"DIR","label":"Director"}]',1,'2026-12-30','migration','2026-12-30','migration'),
('TDR_AWARD:1','TDR_AWARD',1,'[{"code":"COMMGR","role":"COMMGR","label":"Commercial Manager","when":{"field":"makerRole","except":"COMMGR"},"reason":"maker is the Commercial Manager"},{"code":"DIR","role":"DIR","label":"Director"}]',1,'2026-12-30','migration','2026-12-30','migration'),
('BD_CREDENTIAL:1','BD_CREDENTIAL',1,'[{"code":"TDRMGR","role":"TDRMGR","label":"Tender Manager","when":{"field":"makerRole","except":"TDRMGR"},"reason":"maker is the Tender Manager"},{"code":"COMMGR","role":"COMMGR","label":"Commercial Manager","when":{"field":"makerRole","equals":"TDRMGR"},"reason":"The Tender Manager checks it"}]',1,'2026-12-30','migration','2026-12-30','migration'),
('BD_LEAD:1','BD_LEAD',1,'[{"code":"TDRMGR","role":"TDRMGR","label":"Tender Manager","when":{"field":"makerRole","except":"TDRMGR"},"reason":"maker is the Tender Manager"},{"code":"COMMGR","role":"COMMGR","label":"Commercial Manager","when":{"field":"makerRole","equals":"TDRMGR"},"reason":"The Tender Manager checks it"}]',1,'2026-12-30','migration','2026-12-30','migration'),
('BD_OPPORTUNITY:1','BD_OPPORTUNITY',1,'[{"code":"TDRMGR","role":"TDRMGR","label":"Tender Manager","when":{"field":"makerRole","except":"TDRMGR"},"reason":"maker is the Tender Manager"},{"code":"COMMGR","role":"COMMGR","label":"Commercial Manager","when":{"field":"makerRole","equals":"TDRMGR"},"reason":"The Tender Manager checks it"}]',1,'2026-12-30','migration','2026-12-30','migration'),
('BD_DIRECT_AWARD:1','BD_DIRECT_AWARD',1,'[{"code":"COMMGR","role":"COMMGR","label":"Commercial Manager","when":{"field":"makerRole","except":"COMMGR"},"reason":"maker is the Commercial Manager"},{"code":"DIR","role":"DIR","label":"Director"}]',1,'2026-12-30','migration','2026-12-30','migration'),
('BD_OPTION:1','BD_OPTION',1,'[{"code":"COMMGR","role":"COMMGR","label":"Commercial Manager","when":{"field":"makerRole","except":"COMMGR"},"reason":"maker is the Commercial Manager"},{"code":"DIR","role":"DIR","label":"Director","when":{"field":"makerRole","except":"DIR"},"reason":"maker is the Director"}]',1,'2026-12-30','migration','2026-12-30','migration') ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET group_name='Tenders' WHERE group_name='Business Development';
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/bd/settings/rate-schedules','Tenders',17,'Rate setup','bd.settings.manage','settings','ff.bd.p0850',1,90,'2026-12-30','2026-12-30','migration','migration') ON CONFLICT DO NOTHING;
