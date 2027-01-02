-- ERP-138. What the client certified and paid, step by step, until the money is in.
-- What the client left out of a bill and that can be claimed again. It waits for the NCR
-- that it names or for the paper that clears it; then the next bill takes it in.
CREATE TABLE IF NOT EXISTS bill_carried_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 bill_id TEXT NOT NULL REFERENCES bill_bills(id),
 certification_id TEXT NOT NULL REFERENCES bill_certifications(id),
 item_id TEXT REFERENCES bill_client_bill_items(id),
 part_id TEXT REFERENCES proj_payment_parts(id),
 stage_id TEXT REFERENCES proj_payment_stages(id),
 milestone_id TEXT REFERENCES proj_records(id),
 boq_line_id TEXT REFERENCES proj_boq_lines(id),
 extra_item_id TEXT REFERENCES bill_extra_items(id),
 item_code TEXT,
 description TEXT NOT NULL,
 unit TEXT,
 rate_paise INTEGER,
 left_milli INTEGER NOT NULL DEFAULT 0 CHECK(left_milli>=0),
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
 -- The measurements that went back to the book: the next bill takes them, not this row.
 entry_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(entry_ids_json)),
 reason TEXT NOT NULL CHECK(reason IN ('QUANTITY','RATE','DEFERRED','PART_CLAIM')),
 note TEXT,
 ncr_id TEXT REFERENCES qa_ncrs(id),
 ncr_no TEXT,
 state TEXT NOT NULL DEFAULT 'WAITING' CHECK(state IN ('WAITING','CLEARED','BILLED','CLOSED')),
 cleared_on TEXT,
 cleared_note TEXT,
 cleared_file_id TEXT REFERENCES core_files(id),
 CHECK(state<>'CLEARED' OR cleared_on IS NOT NULL),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bill_carried_lines_scope_idx ON bill_carried_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_carried_lines_project_id_idx ON bill_carried_lines(project_id);
CREATE INDEX IF NOT EXISTS bill_carried_lines_bill_id_idx ON bill_carried_lines(bill_id);
CREATE INDEX IF NOT EXISTS bill_carried_lines_certification_id_idx ON bill_carried_lines(certification_id);
CREATE INDEX IF NOT EXISTS bill_carried_lines_item_id_idx ON bill_carried_lines(item_id);
CREATE INDEX IF NOT EXISTS bill_carried_lines_part_id_idx ON bill_carried_lines(part_id);
CREATE INDEX IF NOT EXISTS bill_carried_lines_stage_id_idx ON bill_carried_lines(stage_id);
CREATE INDEX IF NOT EXISTS bill_carried_lines_milestone_id_idx ON bill_carried_lines(milestone_id);
CREATE INDEX IF NOT EXISTS bill_carried_lines_boq_line_id_idx ON bill_carried_lines(boq_line_id);
CREATE INDEX IF NOT EXISTS bill_carried_lines_extra_item_id_idx ON bill_carried_lines(extra_item_id);
CREATE INDEX IF NOT EXISTS bill_carried_lines_ncr_id_idx ON bill_carried_lines(ncr_id);
CREATE INDEX IF NOT EXISTS bill_carried_lines_cleared_file_id_idx ON bill_carried_lines(cleared_file_id);
-- The line of a later bill that claims it again.
ALTER TABLE bill_client_bill_items ADD COLUMN carried_id TEXT REFERENCES bill_carried_lines(id);
CREATE INDEX IF NOT EXISTS bill_client_bill_items_carried_id_idx ON bill_client_bill_items(carried_id);
-- What the client took off beside the contract, and a difference that the Billing Manager
-- explains before it goes on.
ALTER TABLE bill_certifications ADD COLUMN deduction_differences_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(deduction_differences_json));
ALTER TABLE bill_certifications ADD COLUMN big_difference INTEGER NOT NULL DEFAULT 0 CHECK(big_difference IN (0,1));
-- The Project Manager does not agree with a cut: the clause, the authority and the answer.
CREATE TABLE IF NOT EXISTS bill_disputes (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 bill_id TEXT NOT NULL REFERENCES bill_bills(id),
 certification_id TEXT NOT NULL REFERENCES bill_certifications(id),
 reference TEXT NOT NULL,
 opened_on TEXT NOT NULL,
 clause TEXT NOT NULL,
 authority TEXT NOT NULL,
 reason TEXT NOT NULL,
 lines_json TEXT NOT NULL CHECK(json_valid(lines_json)),
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
 state TEXT NOT NULL DEFAULT 'OPEN' CHECK(state IN ('OPEN','WON','PART','LOST')),
 decided_on TEXT,
 decided_ref TEXT,
 decided_file_id TEXT REFERENCES core_files(id),
 won_paise INTEGER CHECK(won_paise>=0),
 UNIQUE(company_id,reference),
 CHECK(state='OPEN' OR (decided_on IS NOT NULL AND decided_file_id IS NOT NULL AND won_paise IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bill_disputes_scope_idx ON bill_disputes(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_disputes_project_id_idx ON bill_disputes(project_id);
CREATE INDEX IF NOT EXISTS bill_disputes_bill_id_idx ON bill_disputes(bill_id);
CREATE INDEX IF NOT EXISTS bill_disputes_certification_id_idx ON bill_disputes(certification_id);
CREATE INDEX IF NOT EXISTS bill_disputes_decided_file_id_idx ON bill_disputes(decided_file_id);
-- Why the client paid less than it certified, from the client's own paper. Without a row the
-- reason is not given. The newest row counts.
CREATE TABLE IF NOT EXISTS bill_short_reasons (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 bill_id TEXT NOT NULL REFERENCES bill_bills(id),
 kind TEXT NOT NULL CHECK(kind IN ('TAX','PENALTY','RECOVERY','FUNDS','CHECKING','OTHER')),
 words TEXT NOT NULL,
 told_on TEXT NOT NULL,
 document_ref TEXT,
 file_id TEXT NOT NULL REFERENCES core_files(id),
 short_paise INTEGER NOT NULL CHECK(short_paise>0),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bill_short_reasons_scope_idx ON bill_short_reasons(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_short_reasons_project_id_idx ON bill_short_reasons(project_id);
CREATE INDEX IF NOT EXISTS bill_short_reasons_bill_id_idx ON bill_short_reasons(bill_id);
CREATE INDEX IF NOT EXISTS bill_short_reasons_file_id_idx ON bill_short_reasons(file_id);
-- A letter that reminds the client. The ERP writes it, the Project Manager approves it, and
-- a person sends it and says when and how.
CREATE TABLE IF NOT EXISTS bill_reminders (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 bill_id TEXT NOT NULL REFERENCES bill_bills(id),
 reference TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('CERTIFICATION','PAYMENT','SHORT')),
 -- 7, 15 or 30 days late; 0 for a letter that a person asked for.
 level INTEGER NOT NULL CHECK(level IN (0,7,15,30)),
 due_on TEXT NOT NULL,
 written_on TEXT NOT NULL,
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
 addressed_to TEXT NOT NULL,
 subject TEXT NOT NULL,
 paragraphs_json TEXT NOT NULL CHECK(json_valid(paragraphs_json)),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','APPROVED','SENT','DROPPED')),
 approved_by TEXT REFERENCES iam_users(id),
 approved_at TEXT,
 sent_on TEXT,
 sent_how TEXT CHECK(sent_how IN ('BY_HAND','POST','EMAIL','PORTAL')),
 sent_ref TEXT,
 dropped_reason TEXT,
 UNIQUE(company_id,reference),
 CHECK(state NOT IN ('APPROVED','SENT') OR approved_by IS NOT NULL),
 CHECK(state<>'SENT' OR (sent_on IS NOT NULL AND sent_how IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bill_reminders_scope_idx ON bill_reminders(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_reminders_project_id_idx ON bill_reminders(project_id);
CREATE INDEX IF NOT EXISTS bill_reminders_bill_id_idx ON bill_reminders(bill_id);
CREATE INDEX IF NOT EXISTS bill_reminders_approved_by_idx ON bill_reminders(approved_by);
CREATE UNIQUE INDEX IF NOT EXISTS bill_reminders_level_key ON bill_reminders(bill_id,kind,level,due_on) WHERE level>0 AND deleted_at IS NULL;
-- Three pages that open from the tracker and from a bill.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/bill/certifications','Client billing',10,'Certifications','bill.home.view','erp.group.commercial','ff.bill.p2218',0,39,'2027-01-05','2027-01-05','migration','migration'),
('/bill/certification-new','Client billing',10,'Record certification','bill.certification.record','erp.group.commercial','ff.bill.p2218',0,39,'2027-01-05','2027-01-05','migration','migration'),
('/bill/receipts','Client billing',10,'Money received','bill.home.view','erp.group.commercial','ff.bill.p2218',1,39,'2027-01-05','2027-01-05','migration','migration') ON CONFLICT DO NOTHING;
