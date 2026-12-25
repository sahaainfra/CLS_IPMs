DELETE FROM ui_navigation_entries WHERE id='/proc/comparisons';
ALTER TABLE proc_comparison_lines DROP COLUMN gate_words;
ALTER TABLE proc_comparison_lines DROP COLUMN gate_result;
