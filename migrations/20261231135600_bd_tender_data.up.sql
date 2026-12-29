-- ERP-356: what the leads, tenders, deposits, submissions and awards of the story need beside the
-- tables of ERP-355: the documents of a tender, its schedule set and its bill of quantities.
-- Money in paise, quantities in thousandths, percentages in thousandths of a per cent.
CREATE TABLE IF NOT EXISTS tdr_documents (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 tender_id TEXT NOT NULL REFERENCES tdr_tenders(id),
 kind TEXT NOT NULL CHECK(kind IN ('NIT','BOQ','CONDITIONS','DRAWINGS','ADDENDUM','OTHER')),
 title TEXT NOT NULL,
 dated_on TEXT,
 file_id TEXT REFERENCES core_files(id)
);
CREATE INDEX IF NOT EXISTS tdr_documents_company ON tdr_documents(company_id);
CREATE INDEX IF NOT EXISTS tdr_documents_tender ON tdr_documents(tender_id);
CREATE INDEX IF NOT EXISTS tdr_documents_file ON tdr_documents(file_id);
-- The schedules a tender is priced from, or compared with. A row names an edition of a book,
-- or our own rates of a place. The cost index is what the NIT states.
CREATE TABLE IF NOT EXISTS tdr_schedules (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 tender_id TEXT NOT NULL REFERENCES tdr_tenders(id),
 position INTEGER NOT NULL,
 use_as TEXT NOT NULL CHECK(use_as IN ('PRICE','COMPARE')),
 book_id TEXT REFERENCES ra_sor_books(id),
 own_place TEXT,
 index_milli INTEGER CHECK(index_milli>0),
 index_place TEXT,
 CHECK((book_id IS NULL)<>(own_place IS NULL))
);
CREATE INDEX IF NOT EXISTS tdr_schedules_company ON tdr_schedules(company_id);
CREATE INDEX IF NOT EXISTS tdr_schedules_tender ON tdr_schedules(tender_id);
CREATE INDEX IF NOT EXISTS tdr_schedules_book ON tdr_schedules(book_id);
CREATE TABLE IF NOT EXISTS tdr_boq_items (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 tender_id TEXT NOT NULL REFERENCES tdr_tenders(id),
 position INTEGER NOT NULL,
 discipline TEXT NOT NULL,
 part TEXT NOT NULL,
 code TEXT NOT NULL,
 description TEXT NOT NULL,
 unit TEXT NOT NULL,
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 sor_item_id TEXT REFERENCES ra_sor_items(id)
);
CREATE INDEX IF NOT EXISTS tdr_boq_items_company ON tdr_boq_items(company_id);
CREATE UNIQUE INDEX IF NOT EXISTS tdr_boq_items_place ON tdr_boq_items(tender_id,position) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS tdr_boq_items_sor_item ON tdr_boq_items(sor_item_id);
CREATE INDEX IF NOT EXISTS tdr_boq_items_tender ON tdr_boq_items(tender_id);
ALTER TABLE bd_leads ADD COLUMN region TEXT;
ALTER TABLE bd_leads ADD COLUMN sector TEXT;
ALTER TABLE bd_leads ADD COLUMN score INTEGER CHECK(score BETWEEN 0 AND 100);
ALTER TABLE bd_opportunities ADD COLUMN source TEXT;
ALTER TABLE bd_opportunities ADD COLUMN region TEXT;
ALTER TABLE bd_opportunities ADD COLUMN sector TEXT;
ALTER TABLE tdr_tenders ADD COLUMN lost_reason TEXT;
ALTER TABLE tdr_team_tasks ADD COLUMN area TEXT NOT NULL DEFAULT 'OTHER' CHECK(area IN ('DECISION','ESTIMATION','TECHNICAL','SITE_VISIT','OTHER'));
ALTER TABLE tdr_eligibility ADD COLUMN code TEXT;
ALTER TABLE tdr_eligibility ADD COLUMN waived_reason TEXT;
ALTER TABLE tdr_eligibility ADD COLUMN inputs TEXT;
ALTER TABLE tdr_bid_decisions ADD COLUMN scores TEXT;
ALTER TABLE tdr_bid_decisions ADD COLUMN score INTEGER CHECK(score BETWEEN 0 AND 100);
ALTER TABLE tdr_addenda ADD COLUMN acknowledged_at TEXT;
ALTER TABLE tdr_addenda ADD COLUMN acknowledged_by TEXT;
ALTER TABLE tdr_queries ADD COLUMN reply_by TEXT;
ALTER TABLE tdr_emd ADD COLUMN kind TEXT NOT NULL DEFAULT 'EMD' CHECK(kind IN ('EMD','FEE'));
ALTER TABLE tdr_emd ADD COLUMN payee TEXT;
ALTER TABLE tdr_emd ADD COLUMN needed_on TEXT;
ALTER TABLE tdr_emd ADD COLUMN refund_due_on TEXT;
ALTER TABLE tdr_submissions ADD COLUMN estimate_id TEXT REFERENCES est_documents(id);
ALTER TABLE tdr_submissions ADD COLUMN estimate_paise INTEGER CHECK(estimate_paise>=0);
ALTER TABLE tdr_submissions ADD COLUMN checklist TEXT NOT NULL DEFAULT '[]';
CREATE INDEX IF NOT EXISTS tdr_submissions_estimate ON tdr_submissions(estimate_id);
-- One paper of each kind is open for a tender at a time.
CREATE UNIQUE INDEX IF NOT EXISTS tdr_bid_decisions_open ON tdr_bid_decisions(tender_id) WHERE state IN ('DRAFT','SUBMITTED','RETURNED','APPROVED') AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS tdr_emd_open ON tdr_emd(tender_id,kind) WHERE state IN ('DRAFT','SUBMITTED','RETURNED','APPROVED') AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS tdr_submissions_open ON tdr_submissions(tender_id) WHERE state IN ('DRAFT','SUBMITTED','RETURNED','APPROVED') AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS tdr_awards_open ON tdr_awards(tender_id) WHERE state IN ('DRAFT','SUBMITTED','RETURNED','APPROVED') AND deleted_at IS NULL;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/bd/tender-data','Tenders',17,'Tender data','bd.tender.view','folder','ff.bd.p0802',1,30,'2026-12-31','2026-12-31','migration','migration') ON CONFLICT DO NOTHING;
