-- What a tender keeps for its pages: the city whose cost index and own rates count, the
-- state of the requirements (ERP-366) and the approved costing (ERP-368). The disciplines,
-- the schedules and the bid cost budget are there since ERP-355 and ERP-356.
ALTER TABLE tdr_tenders ADD COLUMN place_code TEXT;
ALTER TABLE tdr_tenders ADD COLUMN requirements_status TEXT CHECK(requirements_status IN ('DRAFT','SUBMITTED','APPROVED'));
ALTER TABLE tdr_tenders ADD COLUMN costing_id TEXT;
-- The pages of the tenders. The list of ERP-356 keeps its address and leaves the menu.
UPDATE ui_navigation_entries SET menu=0 WHERE id='/bd/tender-data';
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/bd/tender-dashboard','Tenders',17,'Tender dashboard','bd.tender.view','chart','ff.bd.p0802',1,20,'2027-01-05','2027-01-05','migration','migration'),
('/bd/tenders','Tenders',17,'Tender register','bd.tender.view','folder','ff.bd.p0802',1,31,'2027-01-05','2027-01-05','migration','migration'),
('/bd/tender','Tenders',17,'Tender','bd.tender.view','folder','ff.bd.p0802',0,32,'2027-01-05','2027-01-05','migration','migration'),
('/bd/tender/new','Tenders',17,'New tender','bd.tender.create','folder','ff.bd.p0802',0,33,'2027-01-05','2027-01-05','migration','migration'),
('/bd/bid-decisions','Tenders',17,'Go or no-go','bd.bid_decision.view','check','ff.bd.p0802',1,34,'2027-01-05','2027-01-05','migration','migration'),
('/bd/bid-decision','Tenders',17,'Evaluation of a go or no-go','bd.bid_decision.view','check','ff.bd.p0802',0,35,'2027-01-05','2027-01-05','migration','migration'),
('/bd/tender-calendar','Tenders',17,'Tender calendar','bd.tender.view','calendar','ff.bd.p0802',1,36,'2027-01-05','2027-01-05','migration','migration') ON CONFLICT DO NOTHING;
