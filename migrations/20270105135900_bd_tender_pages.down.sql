DELETE FROM ui_navigation_entries WHERE id IN ('/bd/tender-dashboard','/bd/tenders','/bd/tender','/bd/tender/new','/bd/bid-decisions','/bd/bid-decision','/bd/tender-calendar') AND created_by='migration';
UPDATE ui_navigation_entries SET menu=1 WHERE id='/bd/tender-data';
ALTER TABLE tdr_tenders DROP COLUMN costing_id;
ALTER TABLE tdr_tenders DROP COLUMN requirements_status;
ALTER TABLE tdr_tenders DROP COLUMN place_code;
