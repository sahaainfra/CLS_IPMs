DROP TABLE IF EXISTS est_reviews;
DROP TABLE IF EXISTS est_sheet_history;
DROP TABLE IF EXISTS est_sheets;
DROP TABLE IF EXISTS est_versions;
UPDATE ui_navigation_entries SET menu=0 WHERE id IN ('/est/estimates','/est/estimate/new');
DELETE FROM ui_navigation_entries WHERE id IN ('/est/import','/est/compare','/est/resources','/est/takeoffs','/est/takeoff','/est/bbs','/est/bbs/sheet','/est/bbs-summary','/est/mto-delta','/est/mto-explosion','/est/review','/est/bid-price');
DELETE FROM core_feature_flags WHERE origin='20261222040000_est_pages';
