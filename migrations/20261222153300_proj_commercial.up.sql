INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
 SELECT 'ff.ctr.p2101:' || scope || ':' || target,'ff.ctr.p2101',scope,target,enabled,'20261222153300_proj_commercial','2026-12-22','migration','2026-12-22','migration'
 FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
 WHERE true ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
 SELECT 'ff.ctr.p2102:' || scope || ':' || target,'ff.ctr.p2102',scope,target,enabled,'20261222153300_proj_commercial','2026-12-22','migration','2026-12-22','migration'
 FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
 WHERE true ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
VALUES('/proj/money','Projects',3,'Money in and out','proj.project.view','erp.group.projects','ff.proj.p1001',1,43,'2026-12-22','2026-12-22','migration','migration') ON CONFLICT(id) DO UPDATE SET menu=1;
ALTER TABLE proj_contracts ADD COLUMN security_bp INTEGER;
ALTER TABLE proj_contracts ADD COLUMN security_limit_bp INTEGER;
ALTER TABLE proj_defects ADD COLUMN ends_on TEXT;
ALTER TABLE proj_defects ADD COLUMN release_bp INTEGER;
ALTER TABLE proj_defects ADD COLUMN status TEXT;
ALTER TABLE proj_payment_parts ADD COLUMN area_milli INTEGER;
ALTER TABLE proj_payment_parts ADD COLUMN rate_paise INTEGER;
ALTER TABLE proj_payment_parts ADD COLUMN ordinal INTEGER;
ALTER TABLE proj_payment_stages ADD COLUMN parent_code TEXT;
ALTER TABLE proj_payment_stages ADD COLUMN weight_units INTEGER;
ALTER TABLE proj_payment_stages ADD COLUMN ordinal INTEGER;
ALTER TABLE proj_payment_stages ADD COLUMN amount_paise INTEGER;
ALTER TABLE proj_payment_stages ADD COLUMN achieved_bp INTEGER NOT NULL DEFAULT 0;
ALTER TABLE proj_payment_stages ADD COLUMN achieved_on TEXT;
ALTER TABLE proj_payment_stages ADD COLUMN target_on TEXT;
ALTER TABLE proj_payment_stages ADD COLUMN proof_file_id TEXT;
ALTER TABLE proj_payment_stages ADD COLUMN milestone_id TEXT;
ALTER TABLE ctr_milestones ADD COLUMN payment_linked INTEGER NOT NULL DEFAULT 1;
ALTER TABLE ctr_milestones ADD COLUMN name TEXT;
ALTER TABLE ctr_milestones ADD COLUMN achieved_on TEXT;
ALTER TABLE ctr_milestones ADD COLUMN evidence TEXT;
ALTER TABLE ctr_milestones ADD COLUMN billed_on TEXT;
ALTER TABLE proj_wbs_details ADD COLUMN weight_bp INTEGER;
ALTER TABLE proj_wbs_details ADD COLUMN discipline TEXT;
ALTER TABLE proj_wbs_details ADD COLUMN control_account INTEGER;
ALTER TABLE proj_boq_lines ADD COLUMN wbs_code TEXT;
ALTER TABLE proj_boq_lines ADD COLUMN item_code TEXT;
ALTER TABLE proj_boq_lines ADD COLUMN item_title TEXT;
ALTER TABLE proj_boq_lines ADD COLUMN section TEXT;
ALTER TABLE proj_boq_lines ADD COLUMN parent_code TEXT;
ALTER TABLE proj_contract_versions ADD COLUMN estimate_id TEXT;
ALTER TABLE proj_contract_versions ADD COLUMN estimate_revision INTEGER;
ALTER TABLE proj_contract_versions ADD COLUMN exclusion_note TEXT;
CREATE VIEW IF NOT EXISTS proj_dlp_parts AS SELECT * FROM proj_defects;
CREATE VIEW IF NOT EXISTS proj_billing_parts AS SELECT * FROM proj_payment_parts;
CREATE TABLE IF NOT EXISTS ctr_contracts (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 contract_id TEXT NOT NULL REFERENCES proj_contracts(id), pack_id TEXT NOT NULL REFERENCES proj_records(id), terms TEXT NOT NULL, fields TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code), UNIQUE(company_id,project_id,contract_id)
);
CREATE INDEX IF NOT EXISTS ctr_contracts_company_id_idx ON ctr_contracts(company_id);
CREATE INDEX IF NOT EXISTS ctr_contracts_project_id_idx ON ctr_contracts(project_id);
CREATE INDEX IF NOT EXISTS ctr_contracts_contract_id_idx ON ctr_contracts(contract_id);
CREATE INDEX IF NOT EXISTS ctr_contracts_pack_id_idx ON ctr_contracts(pack_id);
CREATE TABLE IF NOT EXISTS bill_client_bills (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 reference TEXT NOT NULL, posted_on TEXT NOT NULL, amount_paise INTEGER NOT NULL CHECK(amount_paise>0), kind TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code), UNIQUE(company_id,project_id,reference)
);
CREATE INDEX IF NOT EXISTS bill_client_bills_company_id_idx ON bill_client_bills(company_id);
CREATE INDEX IF NOT EXISTS bill_client_bills_project_id_idx ON bill_client_bills(project_id);
CREATE TABLE IF NOT EXISTS bill_deductions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 bill_id TEXT NOT NULL REFERENCES bill_client_bills(id), kind TEXT NOT NULL, basis TEXT NOT NULL, amount_paise INTEGER NOT NULL CHECK(amount_paise>=0), party_type TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code), UNIQUE(company_id,project_id,bill_id,kind,party_type)
);
CREATE INDEX IF NOT EXISTS bill_deductions_company_id_idx ON bill_deductions(company_id);
CREATE INDEX IF NOT EXISTS bill_deductions_project_id_idx ON bill_deductions(project_id);
CREATE INDEX IF NOT EXISTS bill_deductions_bill_id_idx ON bill_deductions(bill_id);
CREATE TABLE IF NOT EXISTS bill_client_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 bill_id TEXT NOT NULL REFERENCES bill_client_bills(id), kind TEXT NOT NULL CHECK(kind IN ('STAGE','AREA','MILESTONE','RA')), stage_id TEXT REFERENCES proj_payment_stages(id), part_id TEXT REFERENCES proj_payment_parts(id), claimed_bp INTEGER, area_milli INTEGER, amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code), UNIQUE(company_id,project_id,bill_id,stage_id)
);
CREATE INDEX IF NOT EXISTS bill_client_lines_company_id_idx ON bill_client_lines(company_id);
CREATE INDEX IF NOT EXISTS bill_client_lines_project_id_idx ON bill_client_lines(project_id);
CREATE INDEX IF NOT EXISTS bill_client_lines_bill_id_idx ON bill_client_lines(bill_id);
CREATE INDEX IF NOT EXISTS bill_client_lines_stage_id_idx ON bill_client_lines(stage_id);
CREATE INDEX IF NOT EXISTS bill_client_lines_part_id_idx ON bill_client_lines(part_id);
CREATE TABLE IF NOT EXISTS fin_receipts (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 bill_id TEXT NOT NULL REFERENCES bill_client_bills(id), reference TEXT NOT NULL, posted_on TEXT NOT NULL, amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code), UNIQUE(company_id,project_id,reference)
);
CREATE INDEX IF NOT EXISTS fin_receipts_company_id_idx ON fin_receipts(company_id);
CREATE INDEX IF NOT EXISTS fin_receipts_project_id_idx ON fin_receipts(project_id);
CREATE INDEX IF NOT EXISTS fin_receipts_bill_id_idx ON fin_receipts(bill_id);
CREATE TABLE IF NOT EXISTS fin_payments (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 reference TEXT NOT NULL, posted_on TEXT NOT NULL, account_head TEXT NOT NULL, account_group TEXT NOT NULL, amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code), UNIQUE(company_id,project_id,reference)
);
CREATE INDEX IF NOT EXISTS fin_payments_company_id_idx ON fin_payments(company_id);
CREATE INDEX IF NOT EXISTS fin_payments_project_id_idx ON fin_payments(project_id);
CREATE TABLE IF NOT EXISTS proj_boq_imports (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 payload TEXT NOT NULL, record_id TEXT REFERENCES proj_records(id), estimate_id TEXT REFERENCES est_documents(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS proj_boq_imports_company_id_idx ON proj_boq_imports(company_id);
CREATE INDEX IF NOT EXISTS proj_boq_imports_project_id_idx ON proj_boq_imports(project_id);
CREATE INDEX IF NOT EXISTS proj_boq_imports_record_id_idx ON proj_boq_imports(record_id);
CREATE INDEX IF NOT EXISTS proj_boq_imports_estimate_id_idx ON proj_boq_imports(estimate_id);
CREATE TABLE IF NOT EXISTS proj_boq_items (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 record_id TEXT NOT NULL REFERENCES proj_records(id), section TEXT NOT NULL, section_name TEXT NOT NULL, item_code TEXT NOT NULL, title TEXT NOT NULL, parent_code TEXT, wbs_code TEXT NOT NULL, quantity_milli INTEGER NOT NULL, unit TEXT NOT NULL, rate_paise INTEGER NOT NULL, analysis TEXT, source_item_id TEXT REFERENCES est_items(id), line_id TEXT REFERENCES proj_boq_lines(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code), UNIQUE(company_id,project_id,record_id,wbs_code)
);
CREATE INDEX IF NOT EXISTS proj_boq_items_company_id_idx ON proj_boq_items(company_id);
CREATE INDEX IF NOT EXISTS proj_boq_items_project_id_idx ON proj_boq_items(project_id);
CREATE INDEX IF NOT EXISTS proj_boq_items_record_id_idx ON proj_boq_items(record_id);
CREATE INDEX IF NOT EXISTS proj_boq_items_source_item_id_idx ON proj_boq_items(source_item_id);
CREATE INDEX IF NOT EXISTS proj_boq_items_line_id_idx ON proj_boq_items(line_id);
CREATE TABLE IF NOT EXISTS proj_boq_line_norms (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 item_id TEXT NOT NULL REFERENCES proj_boq_items(id), resource_id TEXT NOT NULL REFERENCES est_resources(id), label TEXT NOT NULL, unit TEXT NOT NULL, quantity_milli INTEGER NOT NULL, waste_pct_milli INTEGER NOT NULL, rate_paise INTEGER NOT NULL, amount_paise INTEGER NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code), UNIQUE(company_id,project_id,item_id,resource_id)
);
CREATE INDEX IF NOT EXISTS proj_boq_line_norms_company_id_idx ON proj_boq_line_norms(company_id);
CREATE INDEX IF NOT EXISTS proj_boq_line_norms_project_id_idx ON proj_boq_line_norms(project_id);
CREATE INDEX IF NOT EXISTS proj_boq_line_norms_item_id_idx ON proj_boq_line_norms(item_id);
CREATE INDEX IF NOT EXISTS proj_boq_line_norms_resource_id_idx ON proj_boq_line_norms(resource_id);
CREATE TABLE IF NOT EXISTS proj_wbs_baselines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 record_id TEXT NOT NULL REFERENCES proj_records(id), nodes TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code), UNIQUE(company_id,project_id,record_id)
);
CREATE INDEX IF NOT EXISTS proj_wbs_baselines_company_id_idx ON proj_wbs_baselines(company_id);
CREATE INDEX IF NOT EXISTS proj_wbs_baselines_project_id_idx ON proj_wbs_baselines(project_id);
CREATE INDEX IF NOT EXISTS proj_wbs_baselines_record_id_idx ON proj_wbs_baselines(record_id);

INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
VALUES
 ('/finance/receivables','Finance',20,'Receipts','fin.receipt.view','folder','ff.proj.p1001',0,1,'2026-12-22','2026-12-22','migration','migration'),
 ('/finance/payments','Finance',20,'Payments','fin.payment.view','folder','ff.proj.p1001',0,2,'2026-12-22','2026-12-22','migration','migration'),
 ('/finance/project-pl','Finance',20,'Project P&L','fin.pl.view','folder','ff.proj.p1001',0,3,'2026-12-22','2026-12-22','migration','migration'),
 ('/bill/advances','Billing',21,'Advances','bill.advance.view','folder','ff.proj.p1001',0,1,'2026-12-22','2026-12-22','migration','migration'),
 ('/bill/retention','Billing',21,'Retention','bill.retention.view','folder','ff.proj.p1001',0,2,'2026-12-22','2026-12-22','migration','migration')
ON CONFLICT(id) DO NOTHING;
UPDATE ui_navigation_entries SET permission='proj.boq.import' WHERE id='/proj/boq-import';
