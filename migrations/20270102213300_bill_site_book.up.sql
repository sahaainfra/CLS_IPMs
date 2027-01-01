-- ERP-133. The client's measurement book is filled from the approved measurements of
-- the site. Each row of the site stands in one entry only: the index below holds it,
-- also when two people press at the same moment.
CREATE TABLE IF NOT EXISTS bill_mb_sources (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 entry_id TEXT NOT NULL REFERENCES bill_mb_entries(id),
 source_type TEXT NOT NULL DEFAULT 'SITE_MEASUREMENT' CHECK(source_type IN ('SITE_MEASUREMENT')),
 source_id TEXT NOT NULL REFERENCES site_daily_measures(id),
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bill_mb_sources_scope_idx ON bill_mb_sources(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_mb_sources_project_id_idx ON bill_mb_sources(project_id);
CREATE INDEX IF NOT EXISTS bill_mb_sources_entry_id_idx ON bill_mb_sources(entry_id);
CREATE INDEX IF NOT EXISTS bill_mb_sources_source_id_idx ON bill_mb_sources(source_id);
CREATE UNIQUE INDEX IF NOT EXISTS bill_mb_sources_once_key ON bill_mb_sources(company_id,source_type,source_id) WHERE deleted_at IS NULL;
-- What the staff of the client measured again, from the sheet that they signed: one
-- check of a level for an entry. The entry keeps the last one in its own columns.
CREATE TABLE IF NOT EXISTS bill_mb_checks (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 entry_id TEXT NOT NULL REFERENCES bill_mb_entries(id),
 level TEXT NOT NULL CHECK(level IN ('JE','AE','EE','PMC_QS','AE_ENGINEER')),
 checked_by_name TEXT NOT NULL,
 checked_by_firm TEXT NOT NULL,
 checked_on TEXT NOT NULL,
 place TEXT,
 checked_milli INTEGER NOT NULL CHECK(checked_milli>=0),
 -- Ours less theirs.
 difference_milli INTEGER NOT NULL,
 reason TEXT,
 file_id TEXT NOT NULL REFERENCES core_files(id),
 entered_offline INTEGER NOT NULL DEFAULT 0 CHECK(entered_offline IN (0,1)),
 made_at TEXT,
 CHECK(difference_milli=0 OR reason IS NOT NULL),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bill_mb_checks_scope_idx ON bill_mb_checks(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_mb_checks_project_id_idx ON bill_mb_checks(project_id);
CREATE INDEX IF NOT EXISTS bill_mb_checks_entry_id_idx ON bill_mb_checks(entry_id);
CREATE INDEX IF NOT EXISTS bill_mb_checks_file_id_idx ON bill_mb_checks(file_id);
CREATE UNIQUE INDEX IF NOT EXISTS bill_mb_checks_level_key ON bill_mb_checks(entry_id,level) WHERE deleted_at IS NULL;
-- The revisions that the entry names, as in every record with drawings.
ALTER TABLE bill_mb_entries ADD COLUMN drawing_refs_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(drawing_refs_json));
CREATE INDEX IF NOT EXISTS bill_mb_entries_day_idx ON bill_mb_entries(company_id,project_id,measured_on);
-- A tab of the measurement book, not a line of the menu.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/bill/client-check','Client billing',10,'Client check','bill.mb.view','erp.group.commercial','ff.bill.p2213',0,34,'2027-01-02','2027-01-02','migration','migration') ON CONFLICT DO NOTHING;
