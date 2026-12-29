DELETE FROM ui_navigation_entries WHERE id='/finance/settings/accounts' AND created_by='migration';
DELETE FROM core_feature_flags WHERE origin='20261231115700_fin_accounts_base';
DROP TABLE IF EXISTS fin_options;
