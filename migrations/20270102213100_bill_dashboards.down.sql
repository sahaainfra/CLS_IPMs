UPDATE ui_navigation_entries SET position=31,updated_at='2026-12-31',updated_by='migration' WHERE id='/bill/home';
DELETE FROM ui_navigation_entries WHERE id='/bill/qs' AND created_by='migration';
DELETE FROM core_feature_flags WHERE origin='20270102213100_bill_dashboards';
