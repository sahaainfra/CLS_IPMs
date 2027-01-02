DELETE FROM ui_navigation_entries WHERE id='/admin/rate-library/lead-lift';
DELETE FROM core_feature_flags WHERE flag='ff.mdm.p0652';
DROP TABLE IF EXISTS ra_lead_lift;
DROP TABLE IF EXISTS ra_resource_rates;
DROP TABLE IF EXISTS ra_rate_sheets;
