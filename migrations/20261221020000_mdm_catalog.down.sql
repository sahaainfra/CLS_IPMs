DELETE FROM ui_navigation_entries WHERE id IN ('/admin/items/categories','/admin/items/migration','/admin/rate-library','/admin/partners','/admin/partners/approvals','/admin/items/item','/admin/partners/partner','/admin/partners/new');
UPDATE ui_navigation_entries SET permission='mdm.item.create' WHERE id='/admin/items/new';
DELETE FROM wf_definitions WHERE id='MDM_STEWARD:1';
DROP INDEX IF EXISTS mdm_check_name;
DROP TABLE IF EXISTS mdm_item_specs;
DROP TABLE IF EXISTS mdm_catalog;
