DELETE FROM ui_navigation_entries WHERE id IN ('/bd/settings/overheads-profit','/bd/settings/overheads-profit/profile');
DELETE FROM core_feature_flags WHERE origin='20261231136500_bd_ohp';
ALTER TABLE ra_disciplines DROP COLUMN project_types;
DROP TABLE IF EXISTS bd_ohp_book_years;
DROP TABLE IF EXISTS bd_ohp_norms;
DROP TABLE IF EXISTS ra_ohp_options;
-- The older table has no finance cost, no basis on the bid value and no line without a percentage.
CREATE TABLE IF NOT EXISTS ra_ohp_lines_355 (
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
INSERT INTO ra_ohp_lines_355(id,company_id,created_at,created_by,updated_at,updated_by,deleted_at,version,profile_id,position,kind,name,basis,pct_milli,note)
 SELECT id,company_id,created_at,created_by,updated_at,updated_by,deleted_at,version,profile_id,position,CASE kind WHEN 'FINANCE' THEN 'OTHER' ELSE kind END,name,CASE basis WHEN 'BID' THEN 'RUNNING' ELSE basis END,coalesce(pct_milli,0),note FROM ra_ohp_lines WHERE deleted_at IS NULL;
DROP TABLE IF EXISTS ra_ohp_lines;
ALTER TABLE ra_ohp_lines_355 RENAME TO ra_ohp_lines;
CREATE INDEX IF NOT EXISTS ra_ohp_lines_profile ON ra_ohp_lines(profile_id);
DROP INDEX IF EXISTS ra_ohp_profiles_open;
DROP INDEX IF EXISTS ra_ohp_profiles_in_force;
ALTER TABLE ra_ohp_profiles DROP COLUMN effective_from;
ALTER TABLE ra_ohp_profiles DROP COLUMN value_to_paise;
ALTER TABLE ra_ohp_profiles DROP COLUMN value_from_paise;
ALTER TABLE ra_ohp_profiles DROP COLUMN client_kind;
ALTER TABLE ra_ohp_profiles DROP COLUMN bid_type;
ALTER TABLE ra_ohp_profiles DROP COLUMN authority_kind;
ALTER TABLE ra_ohp_profiles DROP COLUMN discipline;
