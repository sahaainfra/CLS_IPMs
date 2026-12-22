-- Retain audited estimate allocations on rollback.
UPDATE ui_navigation_entries SET group_name='Estimates',group_order=17,position=1 WHERE id='/est/rates';
UPDATE ui_navigation_entries SET id='/estimates',label='Estimates',permission='est.estimate.create',icon='folder',flag='ff.ui.p0307' WHERE id='/est/home';
DELETE FROM ui_navigation_entries WHERE flag='ff.est.p0901';
DELETE FROM core_feature_flags WHERE origin='20261222021800_est_home';
