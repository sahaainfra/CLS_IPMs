-- ERP-059: material reconciliations and the Stores reports.
-- Every figure of a line is pulled from the stock ledger. A line without a
-- standard has no quantity that should have been used, and is not called over.
CREATE TABLE IF NOT EXISTS inv_reconciliations (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 store_id TEXT REFERENCES inv_stores(id),
 from_on TEXT NOT NULL,
 to_on TEXT NOT NULL CHECK(to_on>=from_on),
 state TEXT NOT NULL CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED')),
 excess_paise INTEGER NOT NULL DEFAULT 0 CHECK(excess_paise>=0),
 recovery_paise INTEGER NOT NULL DEFAULT 0 CHECK(recovery_paise>=0),
 pulled_at TEXT NOT NULL,
 approved_on TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS inv_reconciliations_company_id_idx ON inv_reconciliations(company_id);
CREATE INDEX IF NOT EXISTS inv_reconciliations_project_id_idx ON inv_reconciliations(project_id);
CREATE INDEX IF NOT EXISTS inv_reconciliations_store_id_idx ON inv_reconciliations(store_id);
CREATE TABLE IF NOT EXISTS inv_reconciliation_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reconciliation_id TEXT NOT NULL REFERENCES inv_reconciliations(id),
 position INTEGER NOT NULL,
 item_id TEXT NOT NULL REFERENCES mdm_items(id),
 unit TEXT NOT NULL,
 opening_milli INTEGER NOT NULL, opening_paise INTEGER NOT NULL,
 received_milli INTEGER NOT NULL, received_paise INTEGER NOT NULL,
 transfer_in_milli INTEGER NOT NULL, transfer_in_paise INTEGER NOT NULL,
 transfer_out_milli INTEGER NOT NULL, transfer_out_paise INTEGER NOT NULL,
 issued_milli INTEGER NOT NULL, issued_paise INTEGER NOT NULL,
 returned_milli INTEGER NOT NULL, returned_paise INTEGER NOT NULL,
 adjusted_milli INTEGER NOT NULL, adjusted_paise INTEGER NOT NULL,
 closing_milli INTEGER NOT NULL, closing_paise INTEGER NOT NULL,
 rate_paise INTEGER NOT NULL,
 -- What was issued by kind, what should have been used and why not, what is on the
 -- road, and what may be recovered from whom.
 detail TEXT NOT NULL,
 should_milli INTEGER,
 -- Hundredths of a percent. A number of its own needs a reason.
 allowance INTEGER NOT NULL CHECK(allowance>=0 AND allowance<=10000),
 own_allowance INTEGER CHECK(own_allowance IS NULL OR (own_allowance>=0 AND own_allowance<=10000)),
 allowance_reason TEXT,
 excess_milli INTEGER, excess_paise INTEGER,
 recovery_paise INTEGER NOT NULL DEFAULT 0,
 physical_milli INTEGER CHECK(physical_milli IS NULL OR physical_milli>=0),
 count_id TEXT REFERENCES inv_counts(id),
 remarks TEXT,
 CHECK(own_allowance IS NULL OR allowance_reason IS NOT NULL),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS inv_reconciliation_lines_company_id_idx ON inv_reconciliation_lines(company_id);
CREATE INDEX IF NOT EXISTS inv_reconciliation_lines_project_id_idx ON inv_reconciliation_lines(project_id);
CREATE INDEX IF NOT EXISTS inv_reconciliation_lines_reconciliation_id_idx ON inv_reconciliation_lines(reconciliation_id);
CREATE INDEX IF NOT EXISTS inv_reconciliation_lines_item_id_idx ON inv_reconciliation_lines(item_id);
CREATE INDEX IF NOT EXISTS inv_reconciliation_lines_count_id_idx ON inv_reconciliation_lines(count_id);
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.inv.p1610:default:*','ff.inv.p1610','default','*',0,'20261225059000_inv_reconciliations','2026-12-25','migration','2026-12-25','migration'),
('ff.inv.p1610:environment:development','ff.inv.p1610','environment','development',1,'20261225059000_inv_reconciliations','2026-12-25','migration','2026-12-25','migration'),
('ff.inv.p1610:environment:test','ff.inv.p1610','environment','test',1,'20261225059000_inv_reconciliations','2026-12-25','migration','2026-12-25','migration')
ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/inv/reports','Stores',14,'Stores reports','inv.report.view','folder','ff.inv.p1610',1,31,'2026-12-25','2026-12-25','migration','migration'),
('/inv/reconciliations','Stores',14,'Material reconciliation','inv.recon.view','folder','ff.inv.p1610',1,32,'2026-12-25','2026-12-25','migration','migration')
ON CONFLICT DO NOTHING;
INSERT INTO core_photo_purposes(id,code,label,created_at,created_by,updated_at,updated_by) VALUES
('PHYSICAL_STOCK','PHYSICAL_STOCK','Stock in the store','2026-12-25','migration','2026-12-25','migration')
ON CONFLICT DO NOTHING;
INSERT INTO qa_formats(id,module,format_no,title,revision,revised_on,orientation,copy_marks,reason,state,created_at,created_by,updated_at,updated_by) VALUES
('CLS/STR/F-07:0','STR','CLS/STR/F-07','Material reconciliation',0,'2026-12-25','landscape','[]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration')
ON CONFLICT DO NOTHING;
