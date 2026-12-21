DROP TABLE IF EXISTS rmc_tickets;
DROP TABLE IF EXISTS rmc_batches;
DROP TABLE IF EXISTS rmc_pours;
DELETE FROM core_feature_flags WHERE origin='20261221102000_rmc_register';
