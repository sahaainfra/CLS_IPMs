DELETE FROM ui_navigation_entries WHERE created_by='migration' AND id IN ('/finance/chart-of-accounts','/finance/accounts/account','/finance/cost-codes','/finance/category-mapping','/finance/bank-accounts','/finance/gst-settings','/finance/posting-rules');
DELETE FROM core_feature_flags WHERE origin='20261224250000_fin_pages';
DROP TABLE IF EXISTS fin_posting_rules;
