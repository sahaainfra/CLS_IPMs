-- Issues and returns. The heads and lines came with inv_core; these are the
-- columns of the receiver, the machine, the handover and what came back.
ALTER TABLE inv_issue_slips ADD COLUMN wbs_code TEXT;
ALTER TABLE inv_issue_slips ADD COLUMN requisition_id TEXT REFERENCES inv_requisitions(id);
ALTER TABLE inv_issue_slips ADD COLUMN receiver_name TEXT;
ALTER TABLE inv_issue_slips ADD COLUMN receiver_last4 TEXT;
ALTER TABLE inv_issue_slips ADD COLUMN operator_name TEXT;
ALTER TABLE inv_issue_slips ADD COLUMN meter_milli INTEGER CHECK(meter_milli>=0);
ALTER TABLE inv_issue_slips ADD COLUMN work_order_id TEXT;
ALTER TABLE inv_issue_slips ADD COLUMN note TEXT;
ALTER TABLE inv_issue_slips ADD COLUMN posted_at TEXT;
ALTER TABLE inv_issue_slips ADD COLUMN acknowledged_how TEXT CHECK(acknowledged_how IN ('APP','CODE','PAPER'));
ALTER TABLE inv_issue_slips ADD COLUMN acknowledged_name TEXT;
ALTER TABLE inv_issue_slips ADD COLUMN code_hash TEXT;
ALTER TABLE inv_issue_slips ADD COLUMN code_until TEXT;
ALTER TABLE inv_issue_slips ADD COLUMN code_tries INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS inv_issue_slips_requisition_id_idx ON inv_issue_slips(requisition_id);
CREATE INDEX IF NOT EXISTS inv_issue_slips_register_idx ON inv_issue_slips(company_id,project_id,day,reference);
ALTER TABLE inv_issues ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
ALTER TABLE inv_issues ADD COLUMN returnable INTEGER NOT NULL DEFAULT 0;
ALTER TABLE inv_issues ADD COLUMN due_on TEXT;
ALTER TABLE inv_returns ADD COLUMN subcontractor_id TEXT REFERENCES mdm_catalog(id);
ALTER TABLE inv_returns ADD COLUMN reason TEXT;
ALTER TABLE inv_returns ADD COLUMN damaged_paise INTEGER NOT NULL DEFAULT 0;
ALTER TABLE inv_returns ADD COLUMN receiver_name TEXT;
ALTER TABLE inv_returns ADD COLUMN receiver_last4 TEXT;
ALTER TABLE inv_returns ADD COLUMN posted_at TEXT;
ALTER TABLE inv_returns ADD COLUMN acknowledged_by TEXT REFERENCES iam_users(id);
ALTER TABLE inv_returns ADD COLUMN acknowledged_at TEXT;
ALTER TABLE inv_returns ADD COLUMN acknowledged_how TEXT CHECK(acknowledged_how IN ('APP','CODE','PAPER'));
ALTER TABLE inv_returns ADD COLUMN acknowledged_name TEXT;
ALTER TABLE inv_returns ADD COLUMN code_hash TEXT;
ALTER TABLE inv_returns ADD COLUMN code_until TEXT;
ALTER TABLE inv_returns ADD COLUMN code_tries INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS inv_returns_subcontractor_id_idx ON inv_returns(subcontractor_id);
CREATE INDEX IF NOT EXISTS inv_returns_acknowledged_by_idx ON inv_returns(acknowledged_by);
ALTER TABLE inv_return_lines ADD COLUMN reason TEXT;
ALTER TABLE inv_return_lines ADD COLUMN bin_id TEXT REFERENCES inv_bins(id);
CREATE INDEX IF NOT EXISTS inv_return_lines_bin_id_idx ON inv_return_lines(bin_id);
-- What lies in the Damaged bin has a quantity and a value of its own, apart from
-- the stock that can go out. Its moves carry the word of the bin.
ALTER TABLE inv_stock ADD COLUMN damaged_milli INTEGER NOT NULL DEFAULT 0 CHECK(damaged_milli>=0);
ALTER TABLE inv_stock ADD COLUMN damaged_paise INTEGER NOT NULL DEFAULT 0 CHECK(damaged_paise>=0);
ALTER TABLE inv_stock_moves ADD COLUMN bin TEXT;
-- Quality tested an old lot again and lets it go out after its shelf life.
ALTER TABLE inv_lots ADD COLUMN released_on TEXT;
-- What came back to a receipt or a lot that an issue had used.
ALTER TABLE inv_stock_uses ADD COLUMN returned_milli INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS inv_stock_uses_line_idx ON inv_stock_uses(company_id,line_id);
INSERT INTO core_photo_purposes(id,code,label,created_at,created_by,updated_at,updated_by) VALUES
('HANDOVER','HANDOVER','Material handed over','2026-12-25','migration','2026-12-25','migration'),
('RECEIVER','RECEIVER','Receiver of the material','2026-12-25','migration','2026-12-25','migration'),
('SIGNED_SLIP','SIGNED_SLIP','Signed slip','2026-12-25','migration','2026-12-25','migration'),
('RETURNED','RETURNED','Material that came back','2026-12-25','migration','2026-12-25','migration')
ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/inv/issues','Stores',14,'Issues','inv.home.view','folder','ff.inv.p1604',1,24,'2026-12-25','2026-12-25','migration','migration'),
('/inv/returns','Stores',14,'Returns to store','inv.home.view','folder','ff.inv.p1604',1,25,'2026-12-25','2026-12-25','migration','migration')
ON CONFLICT DO NOTHING;
