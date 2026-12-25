-- The credit a vendor normally gives. A quotation with less is told so.
ALTER TABLE proc_vendor_categories ADD COLUMN payment_term_id TEXT REFERENCES mdm_payment_terms(id);
CREATE INDEX IF NOT EXISTS proc_vendor_categories_term ON proc_vendor_categories(payment_term_id);
-- What is asked for, why fewer than three vendors, and when it went out and closed.
ALTER TABLE proc_rfqs ADD COLUMN terms TEXT;
ALTER TABLE proc_rfqs ADD COLUMN few_reason TEXT;
ALTER TABLE proc_rfqs ADD COLUMN sent_on TEXT;
ALTER TABLE proc_rfqs ADD COLUMN closed_on TEXT;
-- The lines of indents that one request line asks for together.
ALTER TABLE proc_indent_lines ADD COLUMN rfq_line_id TEXT REFERENCES proc_rfq_lines(id);
CREATE INDEX IF NOT EXISTS proc_indent_lines_rfq ON proc_indent_lines(rfq_line_id);
-- Days from the goods received, as the vendor wrote them.
ALTER TABLE proc_quotes ADD COLUMN credit_days INTEGER NOT NULL DEFAULT 0 CHECK(credit_days>=0);
CREATE UNIQUE INDEX IF NOT EXISTS proc_quotes_one ON proc_quotes(rfq_id,vendor_id) WHERE deleted_at IS NULL;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/proc/vendors-by-category','Procurement',13,'Approved vendors','proc.rfq.view','folder','ff.proc.p1503',1,23,'2026-12-25','2026-12-25','migration','migration'),
('/proc/rfqs','Procurement',13,'Requests for quotation','proc.rfq.view','folder','ff.proc.p1503',1,24,'2026-12-25','2026-12-25','migration','migration')
ON CONFLICT DO NOTHING;
