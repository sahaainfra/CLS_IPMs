-- ERP-139. GST tax invoices to the client, and the credit and debit notes on them.
-- The next number of each registration (GSTIN), financial year and kind of paper. It moves
-- only inside the save of an approval, so a number is never lost.
CREATE TABLE IF NOT EXISTS bill_invoice_counters (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 gstin TEXT NOT NULL,
 fy TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('INVOICE','NOTE')),
 next_no INTEGER NOT NULL CHECK(next_no>0),
 UNIQUE(company_id,gstin,fy,kind)
);
-- One row for an invoice (INVOICE) and for each note on it (CREDIT lowers it, DEBIT raises it).
-- The server fills every figure from the bill or its certificate. The amounts of a note are
-- positive: its kind says the direction. The number is taken at the approval.
CREATE TABLE IF NOT EXISTS bill_tax_invoices (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 doc_kind TEXT NOT NULL CHECK(doc_kind IN ('INVOICE','CREDIT','DEBIT')),
 bill_id TEXT NOT NULL REFERENCES bill_bills(id),
 certification_id TEXT REFERENCES bill_certifications(id),
 invoice_id TEXT REFERENCES bill_tax_invoices(id),
 moment TEXT NOT NULL CHECK(moment IN ('CERTIFICATION','SUBMISSION','PAYMENT')),
 reason TEXT CHECK(reason IN ('CERTIFICATION','REVISION','RATE','SETTLEMENT')),
 reason_words TEXT,
 reference TEXT,
 invoice_on TEXT,
 gstin_from TEXT,
 gstin_to TEXT,
 place_state TEXT,
 sac_code TEXT,
 description TEXT,
 parties_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(parties_json)),
 gst_bp INTEGER CHECK(gst_bp BETWEEN 0 AND 10000),
 taxable_paise INTEGER NOT NULL DEFAULT 0 CHECK(taxable_paise>=0),
 cgst_paise INTEGER NOT NULL DEFAULT 0 CHECK(cgst_paise>=0),
 sgst_paise INTEGER NOT NULL DEFAULT 0 CHECK(sgst_paise>=0),
 igst_paise INTEGER NOT NULL DEFAULT 0 CHECK(igst_paise>=0),
 total_paise INTEGER NOT NULL DEFAULT 0 CHECK(total_paise=taxable_paise+cgst_paise+sgst_paise+igst_paise),
 -- What a note changes in the money that the client owes for the bill. A difference of the
 -- certification is in the certified net already, so it is 0 there.
 owed_paise INTEGER NOT NULL DEFAULT 0 CHECK(owed_paise>=0),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','APPROVED','CANCELLED')),
 sent_back TEXT,
 approved_by TEXT REFERENCES iam_users(id),
 approved_at TEXT,
 irn_state TEXT NOT NULL DEFAULT 'NOT_NEEDED' CHECK(irn_state IN ('NOT_NEEDED','PENDING','GENERATED')),
 irn TEXT,
 ack_no TEXT,
 ack_on TEXT,
 irn_qr TEXT,
 source TEXT NOT NULL DEFAULT 'ERP' CHECK(source IN ('ERP','EARLIER')),
 CHECK((doc_kind='INVOICE')=(invoice_id IS NULL)),
 CHECK((doc_kind='INVOICE')=(reason IS NULL)),
 CHECK(state<>'APPROVED' OR (reference IS NOT NULL AND invoice_on IS NOT NULL AND gstin_from IS NOT NULL AND gstin_to IS NOT NULL)),
 CHECK(irn_state<>'GENERATED' OR (irn IS NOT NULL AND ack_no IS NOT NULL AND ack_on IS NOT NULL AND irn_qr IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bill_tax_invoices_scope_idx ON bill_tax_invoices(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_tax_invoices_project_id_idx ON bill_tax_invoices(project_id);
CREATE INDEX IF NOT EXISTS bill_tax_invoices_certification_id_idx ON bill_tax_invoices(certification_id);
CREATE INDEX IF NOT EXISTS bill_tax_invoices_invoice_id_idx ON bill_tax_invoices(invoice_id);
CREATE INDEX IF NOT EXISTS bill_tax_invoices_approved_by_idx ON bill_tax_invoices(approved_by);
CREATE INDEX IF NOT EXISTS bill_tax_invoices_bill_id_idx ON bill_tax_invoices(bill_id);
CREATE UNIQUE INDEX IF NOT EXISTS bill_tax_invoices_bill_key ON bill_tax_invoices(bill_id) WHERE doc_kind='INVOICE' AND state<>'CANCELLED' AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS bill_tax_invoices_number_key ON bill_tax_invoices(company_id,gstin_from,reference) WHERE reference IS NOT NULL;
-- The Accounts Manager approves an invoice and a note.
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('BILL_TAX_INVOICE:1','BILL_TAX_INVOICE',1,'[{"code":"ACCMGR","role":"ACCMGR","label":"Accounts Manager"}]',1,'2027-01-05','migration','2027-01-05','migration') ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET permission='bill.invoice.view' WHERE id='/bill/tax-invoices';
