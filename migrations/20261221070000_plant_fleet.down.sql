DELETE FROM ui_navigation_entries WHERE flag IN ('ff.plant.p1705','ff.plant.p1706','ff.plant.p1707') AND created_by='migration';
UPDATE ui_navigation_entries SET menu=0 WHERE id='/plant/maintenance' AND flag='ff.plant.p1701';
DELETE FROM core_feature_flags WHERE origin='20261221070000_plant_fleet';
DROP TABLE IF EXISTS plant_actions;
DROP TABLE IF EXISTS plant_documents;
DROP TABLE IF EXISTS plant_profiles;
DROP TABLE IF EXISTS plant_paper_types;
