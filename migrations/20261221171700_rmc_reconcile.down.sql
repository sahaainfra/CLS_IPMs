UPDATE ui_navigation_entries SET permission='rmc.register.view' WHERE id='/rmc/consumption' AND permission='rmc.consumption.view';
DROP TABLE IF EXISTS rmc_scales;
DROP TABLE IF EXISTS rmc_silos;
DROP TABLE IF EXISTS inv_issues;
ALTER TABLE rmc_mix_designs DROP COLUMN water;
