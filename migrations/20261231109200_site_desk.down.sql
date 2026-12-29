DELETE FROM ui_navigation_entries WHERE id='/site/quantities' AND created_by='migration';
DELETE FROM wf_definitions WHERE id='SITE_QUANTITIES:1' AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_instances i WHERE i.definition_id=wf_definitions.id);
DROP TABLE IF EXISTS site_quantity_lines;
DROP TABLE IF EXISTS site_quantity_sheets;
