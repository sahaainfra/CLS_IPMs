-- Roll back only an unused register. Preserve issued numbers and workflow history.
DROP TABLE IF EXISTS plant_records;
DROP TABLE IF EXISTS plant_machines;
DELETE FROM core_feature_flags WHERE origin='20261221040000_plant_register';
