DELETE FROM ui_navigation_entries WHERE id='/engg/file' AND created_by='migration';
DROP INDEX IF EXISTS engg_drawing_uses_time_idx;
DROP TABLE IF EXISTS engg_ref_removals;
