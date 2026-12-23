-- Retain operational tables and fields.
DELETE FROM core_feature_flags WHERE origin='20261224120000_planning_field' AND updated_by='migration';
UPDATE ui_navigation_entries SET menu=0,position=13,permission='plan.schedule.view',flag='ff.plan.p1301',label='Planning milestones' WHERE id='/plan/milestones';
UPDATE ui_navigation_entries SET menu=0,position=10,permission='plan.schedule.view',flag='ff.plan.p1301',label='Planning weekly' WHERE id='/plan/weekly';
DELETE FROM ui_navigation_entries WHERE id='/plan/delays' AND created_by='migration';
DELETE FROM ui_navigation_entries WHERE id='/plan/tia' AND created_by='migration';
DELETE FROM ui_navigation_entries WHERE id='/plan/delay-summary' AND created_by='migration';
DELETE FROM ui_navigation_entries WHERE id='/plan/calendars' AND created_by='migration';
UPDATE ui_navigation_entries SET position=24 WHERE id='/plan/gantt';
UPDATE ui_navigation_entries SET position=25 WHERE id='/plan/histogram';
UPDATE ui_navigation_entries SET position=26 WHERE id='/plan/programme';
UPDATE ui_navigation_entries SET position=27 WHERE id='/plan/import';
UPDATE ui_navigation_entries SET position=28 WHERE id='/plan/baselines';
UPDATE ui_navigation_entries SET position=29 WHERE id='/plan/variance';
UPDATE ui_navigation_entries SET position=14 WHERE id='/plan/lookahead';
