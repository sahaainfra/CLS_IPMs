DROP TABLE IF EXISTS mdm_work;
DROP TABLE IF EXISTS mdm_items;
DELETE FROM core_feature_flags WHERE flag='ff.mdm.register' AND origin='mdm_register';
