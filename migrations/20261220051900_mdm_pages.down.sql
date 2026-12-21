UPDATE ui_navigation_entries SET permission='mdm.record.view' WHERE id='/admin/master-data/common/pay-components';
DELETE FROM ui_navigation_entries WHERE flag='ff.mdm.p0603' AND created_by='migration';
DELETE FROM core_feature_flags WHERE origin='mdm_pages';
DROP TABLE IF EXISTS mdm_changes;
DROP TABLE IF EXISTS mdm_item_profiles;
