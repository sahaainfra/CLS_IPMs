DELETE FROM ui_navigation_entries WHERE id IN ('/bd/credentials','/bd/emd','/bd/emd/record','/bd/submission','/bd/bid-results','/bd/competitors','/bd/award','/bd/awards') AND created_by='migration';
DROP INDEX IF EXISTS tdr_credentials_expiry;
ALTER TABLE tdr_emd DROP COLUMN outcome_note;
ALTER TABLE tdr_credentials DROP COLUMN proof;
