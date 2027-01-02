-- The pages of the credentials, the earnest money, the bid, its opening and the award.
-- `proof` names the credentials that the kinds of ERP-355 do not know; they stand as OTHER.
ALTER TABLE tdr_credentials ADD COLUMN proof TEXT CHECK(proof IN ('WORK_ORDER','MACHINERY','KEY_PERSON'));
ALTER TABLE tdr_emd ADD COLUMN outcome_note TEXT;
CREATE INDEX IF NOT EXISTS tdr_credentials_expiry ON tdr_credentials(company_id,expires_on);
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/bd/credentials','Tenders',17,'Credentials','bd.credential.view','folder','ff.bd.p0803',1,37,'2027-01-06','2027-01-06','migration','migration'),
('/bd/emd','Tenders',17,'EMD and tender fees','bd.emd.view','folder','ff.bd.p0803',1,38,'2027-01-06','2027-01-06','migration','migration'),
('/bd/emd/record','Tenders',17,'EMD or tender fee','bd.emd.view','folder','ff.bd.p0803',0,39,'2027-01-06','2027-01-06','migration','migration'),
('/bd/submission','Tenders',17,'Bid submission','bd.submission.view','folder','ff.bd.p0803',1,40,'2027-01-06','2027-01-06','migration','migration'),
('/bd/bid-results','Tenders',17,'Bid opening results','bd.award.view','chart','ff.bd.p0803',1,41,'2027-01-06','2027-01-06','migration','migration'),
('/bd/competitors','Tenders',17,'Competitors','bd.competitor.view','chart','ff.bd.p0803',1,42,'2027-01-06','2027-01-06','migration','migration'),
('/bd/award','Tenders',17,'Award or loss','bd.award.view','check','ff.bd.p0803',0,43,'2027-01-06','2027-01-06','migration','migration'),
('/bd/awards','Tenders',17,'Awards and losses','bd.award.view','check','ff.bd.p0803',1,44,'2027-01-06','2027-01-06','migration','migration') ON CONFLICT DO NOTHING;
