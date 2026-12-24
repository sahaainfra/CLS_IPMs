DELETE FROM ui_navigation_entries WHERE created_by='migration' AND id IN ('/admin/master-data/common/tds-sections','/admin/master-data/common/tds-forms','/admin/master-data/common/currencies','/admin/master-data/common/banks','/admin/master-data/common/payment-terms');
DROP TABLE IF EXISTS mdm_tds_forms;
