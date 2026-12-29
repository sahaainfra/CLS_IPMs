CREATE TABLE ra_cost_indexes_old (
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
-- An index for every book of an authority keeps '*' as its book. The one in force goes first where two share a day.
INSERT OR IGNORE INTO ra_cost_indexes_old(id,company_id,created_at,created_by,updated_at,updated_by,deleted_at,version,authority_id,book_code,year_label,place,state_code,index_milli,effective_from,effective_to,source_note,file_id,state)
 SELECT id,company_id,created_at,created_by,updated_at,updated_by,deleted_at,version,authority_id,coalesce(book_code,'*'),year_label,place,state_code,index_milli,effective_from,effective_to,source_note,file_id,state FROM ra_cost_indexes ORDER BY state='APPROVED' DESC,created_at;
DROP TABLE ra_cost_indexes;
ALTER TABLE ra_cost_indexes_old RENAME TO ra_cost_indexes;
CREATE INDEX ra_cost_indexes_authority ON ra_cost_indexes(authority_id);
CREATE INDEX ra_cost_indexes_file ON ra_cost_indexes(file_id);
DROP TABLE IF EXISTS ra_sor_correction_lines;
-- The older pages know neither headings nor the items of a slip.
DELETE FROM ra_sor_items WHERE (correction_id IS NOT NULL OR rate_kind='NOT_PRICED' OR is_deleted_in_edition=1) AND NOT EXISTS (SELECT 1 FROM ra_own_rates o WHERE o.sor_item_id=ra_sor_items.id) AND NOT EXISTS (SELECT 1 FROM tdr_boq_items q WHERE q.sor_item_id=ra_sor_items.id);
DROP INDEX IF EXISTS ra_sor_items_order;
DROP INDEX IF EXISTS ra_sor_items_correction;
ALTER TABLE ra_sor_items DROP COLUMN correction_id;
ALTER TABLE ra_sor_items DROP COLUMN is_deleted_in_edition;
ALTER TABLE ra_sor_items DROP COLUMN data_book_ref;
ALTER TABLE ra_sor_items DROP COLUMN region_rates_json;
ALTER TABLE ra_sor_items DROP COLUMN rate_note;
ALTER TABLE ra_sor_items DROP COLUMN rate_material_paise;
ALTER TABLE ra_sor_items DROP COLUMN rate_labour_paise;
ALTER TABLE ra_sor_items DROP COLUMN rate_kind;
ALTER TABLE ra_sor_items DROP COLUMN sort_key;
ALTER TABLE ra_sor_items DROP COLUMN item_text;
DROP TABLE IF EXISTS ra_sor_corrections;
DROP TABLE IF EXISTS ra_sor_chapters;
ALTER TABLE ra_sor_books DROP COLUMN title;
DELETE FROM ui_navigation_entries WHERE id IN ('/admin/schedule-of-rates/book','/admin/schedule-of-rates/cost-index');
UPDATE ui_navigation_entries SET group_name='Estimation',group_order=9,label='Schedule of rates',menu=0,position=32 WHERE id='/admin/schedule-of-rates';
DELETE FROM core_feature_flags WHERE origin='20261231136100_mdm_sor_library';
