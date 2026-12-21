DROP TABLE IF EXISTS plant_pm_plans;
DROP TABLE IF EXISTS plant_master_details;
DROP TABLE IF EXISTS plant_paper_rules;
DROP INDEX plant_fleet_no;
ALTER TABLE plant_profiles DROP COLUMN capacity;
ALTER TABLE plant_profiles DROP COLUMN registration;
ALTER TABLE plant_profiles DROP COLUMN engine;
ALTER TABLE plant_profiles DROP COLUMN chassis;
ALTER TABLE plant_machines DROP COLUMN lifting;
ALTER TABLE plant_machines DROP COLUMN road_vehicle;
ALTER TABLE plant_machines DROP COLUMN fleet_no;

UPDATE ui_navigation_entries SET label='Equipment Register' WHERE id='/plant/equipment' AND label='Machine Master';

UPDATE ui_navigation_entries SET label='New Equipment' WHERE id='/plant/equipment/new' AND label='New machine';
