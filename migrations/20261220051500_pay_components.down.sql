DELETE FROM core_feature_flags WHERE origin='20261220051500_pay_components';
DELETE FROM ui_navigation_entries WHERE id='/admin/master-data/common/pay-components' AND created_by='migration';
DROP TABLE IF EXISTS pay_run_components;
DROP TABLE IF EXISTS pay_components;
