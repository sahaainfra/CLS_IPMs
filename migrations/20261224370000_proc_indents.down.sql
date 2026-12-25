DELETE FROM ui_navigation_entries WHERE id='/proc/indents';
DROP INDEX IF EXISTS proc_indent_lines_split;
ALTER TABLE proc_indent_lines DROP COLUMN split_from_id;
ALTER TABLE proc_indent_lines DROP COLUMN left_after_paise;
ALTER TABLE proc_indent_lines DROP COLUMN left_after_milli;
ALTER TABLE proc_indent_lines DROP COLUMN expected_rate_paise;
ALTER TABLE proc_indent_lines DROP COLUMN item_request_id;
