DELETE FROM ui_navigation_entries WHERE id='/me' AND flag='ff.ui.p0313';
DELETE FROM core_feature_flags WHERE origin='20261220050500_my_profile';
DROP TABLE IF EXISTS ui_reporting_lines;
DROP TABLE IF EXISTS ui_profile_layouts;
DROP TABLE IF EXISTS ui_profile_records;
