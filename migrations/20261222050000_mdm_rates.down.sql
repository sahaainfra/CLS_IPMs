DROP TABLE IF EXISTS ra_sor_items;
DROP TABLE IF EXISTS ra_sor_books;
DELETE FROM ui_navigation_entries WHERE id IN ('/admin/schedule-of-rates','/admin/rate-analyses/analysis','/admin/rate-analyses/impact');
UPDATE ui_navigation_entries SET label='Rate analysis',flag='ff.est.p0901',menu=0 WHERE id='/admin/rate-analyses';
UPDATE ui_navigation_entries SET label='Resource Rate Library',group_name='Masters',group_order=17,position=10 WHERE id='/admin/rate-library';
DELETE FROM core_feature_flags WHERE origin='20261222050000_mdm_rates';
