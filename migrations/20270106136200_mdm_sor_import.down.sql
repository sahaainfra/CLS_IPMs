DELETE FROM ui_navigation_entries WHERE id='/admin/schedule-of-rates/import';
DELETE FROM core_feature_flags WHERE origin='20270106136200_mdm_sor_import';
ALTER TABLE ra_sor_items DROP COLUMN inputs_json;
ALTER TABLE ra_sor_items DROP COLUMN source_row;
ALTER TABLE ra_sor_items DROP COLUMN source_sheet;
DROP TABLE IF EXISTS ra_sor_import_maps;
DROP TABLE IF EXISTS ra_sor_imports;
