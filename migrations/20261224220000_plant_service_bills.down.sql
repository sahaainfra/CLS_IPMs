DELETE FROM ui_navigation_entries WHERE id='/plant/service-bills';
DELETE FROM core_feature_flags WHERE flag='ff.plant.p1710';
ALTER TABLE plant_rate_settings DROP COLUMN bill_due_days;
ALTER TABLE plant_rate_settings DROP COLUMN bill_step_hours;
ALTER TABLE plant_rate_settings DROP COLUMN bill_after_days;
DROP TABLE IF EXISTS plant_service_bill_lines;
DROP TABLE IF EXISTS plant_service_bills;
