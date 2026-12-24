DELETE FROM ui_navigation_entries WHERE id='/plant/service-visits';
DELETE FROM core_feature_flags WHERE flag='ff.plant.p1709';
DELETE FROM wf_definitions WHERE id IN ('PLANT_SERVICE_CALL:1','PLANT_SERVICE_VISIT:1');
DELETE FROM plant_paper_types WHERE id='AMC' AND NOT EXISTS(SELECT 1 FROM plant_documents WHERE type='AMC');
ALTER TABLE plant_rate_settings DROP COLUMN came_again_days;
DROP TABLE IF EXISTS plant_service_parts;
DROP TABLE IF EXISTS plant_service_visits;
