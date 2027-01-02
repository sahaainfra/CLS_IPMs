DELETE FROM ui_navigation_entries WHERE id='/site/productivity' AND created_by='migration';
DELETE FROM core_feature_flags WHERE origin='20270105139400_site_productivity';
DROP TABLE IF EXISTS site_productivity_machines;
DROP TABLE IF EXISTS site_productivity_norms;
