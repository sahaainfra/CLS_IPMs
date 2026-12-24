-- ERP-020: invoices and cash spent for service visits, one line per machine.
CREATE TABLE IF NOT EXISTS plant_service_bills (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 number TEXT NOT NULL, project_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('VISIT','AMC','CASH')),
 firm_name TEXT, firm_key TEXT, firm_gstin TEXT, msme TEXT CHECK(msme IN ('YES','NO','UNKNOWN')),
 invoice_no TEXT, invoice_key TEXT, invoice_date TEXT NOT NULL, financial_year TEXT NOT NULL,
 received_on TEXT, due_on TEXT, spent_by TEXT, purpose TEXT,
 taxable_paise INTEGER NOT NULL CHECK(taxable_paise>=0), cgst_paise INTEGER NOT NULL DEFAULT 0 CHECK(cgst_paise>=0),
 sgst_paise INTEGER NOT NULL DEFAULT 0 CHECK(sgst_paise>=0), igst_paise INTEGER NOT NULL DEFAULT 0 CHECK(igst_paise>=0),
 rounding_paise INTEGER NOT NULL DEFAULT 0, total_paise INTEGER NOT NULL CHECK(total_paise>0),
 budget_word TEXT, approved_at TEXT,
 paid_on TEXT, paid_mode TEXT CHECK(paid_mode IN ('BANK','CHEQUE','UPI','CASH')), paid_reference TEXT,
 paid_paise INTEGER CHECK(paid_paise>0), paid_by TEXT, paid_at TEXT,
 CHECK(taxable_paise+cgst_paise+sgst_paise+igst_paise+rounding_paise=total_paise),
 CHECK(kind='CASH' OR (firm_name IS NOT NULL AND invoice_no IS NOT NULL AND received_on IS NOT NULL)),
 CHECK(kind<>'CASH' OR (spent_by IS NOT NULL AND purpose IS NOT NULL)),
 UNIQUE(company_id,number), UNIQUE(company_id,project_id,id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS plant_service_bills_project ON plant_service_bills(project_id,company_id,created_at);
CREATE INDEX IF NOT EXISTS plant_service_bills_invoice ON plant_service_bills(company_id,invoice_key,financial_year);
CREATE TABLE IF NOT EXISTS plant_service_bill_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 bill_id TEXT NOT NULL REFERENCES plant_service_bills(id), position INTEGER NOT NULL,
 machine_id TEXT NOT NULL REFERENCES plant_machines(id), visit_id TEXT REFERENCES plant_service_visits(id),
 paper_id TEXT REFERENCES plant_documents(id), period_from TEXT, period_to TEXT,
 labour_paise INTEGER NOT NULL DEFAULT 0 CHECK(labour_paise>=0), parts_paise INTEGER NOT NULL DEFAULT 0 CHECK(parts_paise>=0),
 travel_paise INTEGER NOT NULL DEFAULT 0 CHECK(travel_paise>=0), tax_paise INTEGER NOT NULL DEFAULT 0,
 total_paise INTEGER NOT NULL, recover INTEGER NOT NULL DEFAULT 0 CHECK(recover IN (0,1)),
 part_reason TEXT, reason TEXT, pm_reason TEXT, pm_reason_by TEXT, pm_reason_at TEXT,
 CHECK(labour_paise+parts_paise+travel_paise+tax_paise=total_paise)
);
CREATE INDEX IF NOT EXISTS plant_service_bill_lines_company ON plant_service_bill_lines(company_id);
CREATE INDEX IF NOT EXISTS plant_service_bill_lines_bill ON plant_service_bill_lines(bill_id,company_id);
CREATE INDEX IF NOT EXISTS plant_service_bill_lines_machine ON plant_service_bill_lines(machine_id,company_id);
CREATE INDEX IF NOT EXISTS plant_service_bill_lines_visit ON plant_service_bill_lines(visit_id,company_id);
CREATE INDEX IF NOT EXISTS plant_service_bill_lines_paper ON plant_service_bill_lines(paper_id);
ALTER TABLE plant_rate_settings ADD COLUMN bill_after_days INTEGER NOT NULL DEFAULT 7;
ALTER TABLE plant_rate_settings ADD COLUMN bill_step_hours INTEGER NOT NULL DEFAULT 48;
ALTER TABLE plant_rate_settings ADD COLUMN bill_due_days INTEGER NOT NULL DEFAULT 7;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.plant.p1710:default:*','ff.plant.p1710','default','*',0,'20261224220000_plant_service_bills','2026-12-24','migration','2026-12-24','migration'),
('ff.plant.p1710:environment:development','ff.plant.p1710','environment','development',1,'20261224220000_plant_service_bills','2026-12-24','migration','2026-12-24','migration'),
('ff.plant.p1710:environment:test','ff.plant.p1710','environment','test',1,'20261224220000_plant_service_bills','2026-12-24','migration','2026-12-24','migration')
ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/plant/service-bills','Plant',15,'Service bills','plant.service.view','receipt','ff.plant.p1710',1,46,'2026-12-24','2026-12-24','migration','migration')
ON CONFLICT DO NOTHING;
