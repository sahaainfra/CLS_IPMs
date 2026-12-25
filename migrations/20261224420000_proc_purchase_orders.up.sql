-- Purchase orders: the reason of an order without a statement, its terms and issue date, the
-- freight of a line, and the company's standard terms for each kind of order.
ALTER TABLE proc_orders ADD COLUMN reason TEXT;
ALTER TABLE proc_orders ADD COLUMN terms TEXT;
ALTER TABLE proc_orders ADD COLUMN issued_on TEXT;
ALTER TABLE proc_order_lines ADD COLUMN freight_paise INTEGER NOT NULL DEFAULT 0 CHECK(freight_paise>=0);
ALTER TABLE proc_order_lines ADD COLUMN comparison_line_id TEXT REFERENCES proc_comparison_lines(id);
CREATE INDEX proc_order_lines_comparison_line_id_idx ON proc_order_lines(comparison_line_id);
CREATE TABLE proc_term_templates (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 type TEXT NOT NULL CHECK(type IN ('PO','HIRE','SERVICE')), terms TEXT NOT NULL
);
CREATE UNIQUE INDEX proc_term_templates_company_id_type_key ON proc_term_templates(company_id,type) WHERE deleted_at IS NULL;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/proc/orders','Procurement',13,'Orders','proc.order.view','folder','ff.proc.p1504',1,26,'2026-12-25','2026-12-25','migration','migration')
ON CONFLICT DO NOTHING;
