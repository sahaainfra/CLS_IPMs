-- Site-to-site transfers and gate passes. The heads and lines came with
-- inv_core; these are the columns of the truck, the receipt, the landed cost
-- and the settlement of what was short or damaged.
ALTER TABLE inv_transfers ADD COLUMN requested_by TEXT REFERENCES iam_users(id);
ALTER TABLE inv_transfers ADD COLUMN offered INTEGER NOT NULL DEFAULT 0;
ALTER TABLE inv_transfers ADD COLUMN costs_borne_by TEXT NOT NULL DEFAULT 'RECEIVING' CHECK(costs_borne_by IN ('RECEIVING','SENDING'));
ALTER TABLE inv_transfers ADD COLUMN cost_paise INTEGER NOT NULL DEFAULT 0 CHECK(cost_paise>=0);
ALTER TABLE inv_transfers ADD COLUMN igst_paise INTEGER NOT NULL DEFAULT 0 CHECK(igst_paise>=0);
ALTER TABLE inv_transfers ADD COLUMN challan_no TEXT;
ALTER TABLE inv_transfers ADD COLUMN vehicle_no TEXT;
ALTER TABLE inv_transfers ADD COLUMN driver_name TEXT;
ALTER TABLE inv_transfers ADD COLUMN driver_phone TEXT;
ALTER TABLE inv_transfers ADD COLUMN eway_bill_no TEXT;
ALTER TABLE inv_transfers ADD COLUMN dispatched_at TEXT;
ALTER TABLE inv_transfers ADD COLUMN dispatched_by TEXT REFERENCES iam_users(id);
ALTER TABLE inv_transfers ADD COLUMN received_at TEXT;
ALTER TABLE inv_transfers ADD COLUMN received_by TEXT REFERENCES iam_users(id);
ALTER TABLE inv_transfers ADD COLUMN checked_at TEXT;
ALTER TABLE inv_transfers ADD COLUMN checked_by TEXT REFERENCES iam_users(id);
CREATE INDEX IF NOT EXISTS inv_transfers_requested_by_idx ON inv_transfers(requested_by);
CREATE INDEX IF NOT EXISTS inv_transfers_dispatched_by_idx ON inv_transfers(dispatched_by);
CREATE INDEX IF NOT EXISTS inv_transfers_received_by_idx ON inv_transfers(received_by);
CREATE INDEX IF NOT EXISTS inv_transfers_checked_by_idx ON inv_transfers(checked_by);
ALTER TABLE inv_transfer_lines ADD COLUMN short_milli INTEGER NOT NULL DEFAULT 0 CHECK(short_milli>=0);
ALTER TABLE inv_transfer_lines ADD COLUMN landed_paise INTEGER NOT NULL DEFAULT 0 CHECK(landed_paise>=0);
ALTER TABLE inv_transfer_lines ADD COLUMN gate_result TEXT;
ALTER TABLE inv_transfer_lines ADD COLUMN gate_words TEXT;
ALTER TABLE inv_transfer_lines ADD COLUMN note TEXT;
ALTER TABLE inv_transfer_lines ADD COLUMN short_settled TEXT CHECK(short_settled IN ('CLAIM','WRITE_OFF'));
ALTER TABLE inv_transfer_lines ADD COLUMN short_settled_on TEXT;
ALTER TABLE inv_transfer_lines ADD COLUMN short_note TEXT;
ALTER TABLE inv_transfer_lines ADD COLUMN damaged_settled TEXT CHECK(damaged_settled IN ('CLAIM','WRITE_OFF'));
ALTER TABLE inv_transfer_lines ADD COLUMN damaged_settled_on TEXT;
ALTER TABLE inv_transfer_lines ADD COLUMN damaged_note TEXT;
-- What it cost to bring the material, each amount with its paper.
CREATE TABLE IF NOT EXISTS inv_transfer_costs (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 transfer_id TEXT NOT NULL REFERENCES inv_transfers(id),
 kind TEXT NOT NULL CHECK(kind IN ('FREIGHT','LOADING','UNLOADING','LIFTING','TOLL')),
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
 source_type TEXT NOT NULL CHECK(source_type IN ('SERVICE','HIRE','VOUCHER')),
 source_ref TEXT NOT NULL,
 order_line_id TEXT REFERENCES proc_order_lines(id),
 entered_on TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS inv_transfer_costs_company_id_project_id_idx ON inv_transfer_costs(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_transfer_costs_project_id_idx ON inv_transfer_costs(project_id);
CREATE INDEX IF NOT EXISTS inv_transfer_costs_transfer_id_idx ON inv_transfer_costs(transfer_id);
CREATE INDEX IF NOT EXISTS inv_transfer_costs_order_line_id_idx ON inv_transfer_costs(order_line_id);
-- The line of a transfer whose loss an adjustment writes off.
ALTER TABLE inv_adjustment_lines ADD COLUMN transfer_line_id TEXT REFERENCES inv_transfer_lines(id);
CREATE INDEX IF NOT EXISTS inv_adjustment_lines_transfer_line_id_idx ON inv_adjustment_lines(transfer_line_id);
ALTER TABLE inv_gate_passes ADD COLUMN for_sale INTEGER NOT NULL DEFAULT 0;
ALTER TABLE inv_gate_pass_lines ADD COLUMN due_on TEXT;
ALTER TABLE inv_gate_pass_lines ADD COLUMN returned_on TEXT;
-- A step of an approval may belong to another project than its document: the
-- Project Manager of each side of a transfer. Empty means the document's own.
ALTER TABLE wf_tasks ADD COLUMN project_id TEXT;
INSERT INTO core_photo_purposes(id,code,label,created_at,created_by,updated_at,updated_by) VALUES
('DISPATCH','DISPATCH','Truck at dispatch','2026-12-25','migration','2026-12-25','migration'),
('ARRIVAL','ARRIVAL','Truck at arrival','2026-12-25','migration','2026-12-25','migration')
ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/inv/transfers','Stores',14,'Transfers and gate passes','inv.home.view','folder','ff.inv.p1605',1,26,'2026-12-25','2026-12-25','migration','migration'),
('/inv/stock/by-site','Stores',14,'Stock by site','inv.home.view','folder','ff.inv.p1605',1,21,'2026-12-25','2026-12-25','migration','migration')
ON CONFLICT DO NOTHING;
