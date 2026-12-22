DELETE FROM ui_navigation_entries WHERE id='/est/reports' AND created_by='migration';
DELETE FROM core_signoff_chains WHERE id IN ('default-estimate','default-rates') AND created_by='migration';
