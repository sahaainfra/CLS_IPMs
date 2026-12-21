DELETE FROM ui_navigation_entries WHERE flag IN ('ff.plant.p1702','ff.plant.p1703','ff.plant.p1704') AND created_by='migration';
DELETE FROM core_feature_flags WHERE origin='20261221060000_plant_operations';
DROP TABLE IF EXISTS plant_entries;
