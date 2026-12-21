DELETE FROM ui_navigation_entries WHERE id IN ('/plant/dashboard','/plant/maintenance','/plant/record') AND flag='ff.plant.p1701';
UPDATE ui_navigation_entries SET id='/plant',label='Plant and equipment',permission='plant.machine.create',flag='ff.ui.p0307' WHERE id='/plant/home';
DELETE FROM core_feature_flags WHERE origin='20261221050000_plant_home';
DROP TABLE IF EXISTS plant_reconciliations;
DROP TABLE IF EXISTS plant_checks;
DROP TABLE IF EXISTS plant_weekly_use;
