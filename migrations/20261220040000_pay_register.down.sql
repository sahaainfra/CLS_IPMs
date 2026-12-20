DROP TABLE IF EXISTS pay_items;
DROP TABLE IF EXISTS pay_periods;
DELETE FROM core_feature_flags WHERE origin='20261220040000_pay_register';
