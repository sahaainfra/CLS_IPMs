DELETE FROM ui_navigation_entries WHERE id='/bill/client-check' AND created_by='migration';
DROP INDEX IF EXISTS bill_mb_entries_day_idx;
ALTER TABLE bill_mb_entries DROP COLUMN drawing_refs_json;
DROP TABLE IF EXISTS bill_mb_checks;
DROP TABLE IF EXISTS bill_mb_sources;
