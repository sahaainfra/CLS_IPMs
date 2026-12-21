DELETE FROM core_feature_flags WHERE origin='20261221110000_rmc_home';
DELETE FROM ui_navigation_entries WHERE id IN ('/rmc/batches','/rmc/requisitions','/rmc/delivery-tickets','/rmc/consumption') AND flag='ff.rmc.p2002';
UPDATE ui_navigation_entries SET id='/batching', label='Ready-mix concrete',permission='rmc.batch.create',flag='ff.ui.p0307' WHERE id='/rmc/home';
ALTER TABLE rmc_batches DROP COLUMN cost_paise;
ALTER TABLE rmc_batches DROP COLUMN material_milli;
