DELETE FROM ui_navigation_entries WHERE id='/ctr/work-rfqs' AND created_by='migration';
ALTER TABLE bud_lines DROP COLUMN work_rates;
ALTER TABLE proc_comparisons DROP COLUMN work_choice;
ALTER TABLE proc_quotes DROP COLUMN work_offer;
ALTER TABLE proc_rfq_lines DROP COLUMN work_source;
ALTER TABLE proc_rfqs DROP COLUMN work_scope;
