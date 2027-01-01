-- The bills of a hirer of shuttering, checked against the pieces and the days that
-- we had, and its claims for damage and loss, checked against our own papers.
CREATE TABLE IF NOT EXISTS shut_hire_bills (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 project_id TEXT NOT NULL,
 reference TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('RENT','CLAIM')),
 vendor_id TEXT NOT NULL REFERENCES mdm_catalog(id),
 period TEXT,
 -- The work that carries the rent.
 wbs_code TEXT,
 bill_no TEXT NOT NULL,
 bill_on TEXT NOT NULL,
 billed_paise INTEGER NOT NULL CHECK(billed_paise>=0),
 cgst_paise INTEGER NOT NULL DEFAULT 0 CHECK(cgst_paise>=0),
 sgst_paise INTEGER NOT NULL DEFAULT 0 CHECK(sgst_paise>=0),
 igst_paise INTEGER NOT NULL DEFAULT 0 CHECK(igst_paise>=0),
 expected_paise INTEGER NOT NULL CHECK(expected_paise>=0),
 passed_paise INTEGER NOT NULL CHECK(passed_paise>=0 AND passed_paise<=billed_paise),
 passed_cgst_paise INTEGER NOT NULL DEFAULT 0 CHECK(passed_cgst_paise>=0),
 passed_sgst_paise INTEGER NOT NULL DEFAULT 0 CHECK(passed_sgst_paise>=0),
 passed_igst_paise INTEGER NOT NULL DEFAULT 0 CHECK(passed_igst_paise>=0),
 total_paise INTEGER NOT NULL CHECK(total_paise>=0),
 tds_code TEXT, tds_paise INTEGER NOT NULL DEFAULT 0 CHECK(tds_paise>=0),
 note TEXT,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','APPROVED')),
 sent_back TEXT,
 approved_on TEXT,
 UNIQUE(company_id,reference),
 CHECK((kind='RENT')=(period IS NOT NULL)),
 CHECK(kind<>'RENT' OR wbs_code IS NOT NULL),
 CHECK(igst_paise=0 OR (cgst_paise=0 AND sgst_paise=0)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS shut_hire_bill_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 project_id TEXT NOT NULL,
 bill_id TEXT NOT NULL REFERENCES shut_hire_bills(id),
 position INTEGER NOT NULL,
 item_id TEXT NOT NULL REFERENCES shut_items(id),
 outcome TEXT CHECK(outcome IN ('SCRAP','LOST')),
 -- Pieces times days of a rent bill, pieces of a claim, in thousandths.
 billed_milli INTEGER CHECK(billed_milli>=0),
 billed_paise INTEGER NOT NULL CHECK(billed_paise>=0),
 held_milli INTEGER NOT NULL DEFAULT 0 CHECK(held_milli>=0),
 short_milli INTEGER NOT NULL DEFAULT 0 CHECK(short_milli>=0),
 idle_milli INTEGER NOT NULL DEFAULT 0 CHECK(idle_milli>=0),
 ranges_json TEXT NOT NULL DEFAULT '[]',
 rate_paise INTEGER CHECK(rate_paise>=0),
 rate_basis TEXT CHECK(rate_basis IN ('DAY','MONTH')),
 expected_paise INTEGER NOT NULL CHECK(expected_paise>=0),
 passed_paise INTEGER NOT NULL CHECK(passed_paise>=0 AND passed_paise<=billed_paise),
 reason TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS shut_hire_bills_project ON shut_hire_bills(project_id,state);
CREATE INDEX IF NOT EXISTS shut_hire_bills_vendor ON shut_hire_bills(vendor_id);
-- One bill of a hirer for a month, and one bill number once for each kind.
CREATE UNIQUE INDEX IF NOT EXISTS shut_hire_bills_month ON shut_hire_bills(company_id,project_id,vendor_id,period) WHERE deleted_at IS NULL AND kind='RENT';
CREATE UNIQUE INDEX IF NOT EXISTS shut_hire_bills_number ON shut_hire_bills(company_id,vendor_id,bill_no,bill_on) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS shut_hire_bill_lines_project ON shut_hire_bill_lines(project_id);
CREATE INDEX IF NOT EXISTS shut_hire_bill_lines_company ON shut_hire_bill_lines(company_id);
CREATE INDEX IF NOT EXISTS shut_hire_bill_lines_bill ON shut_hire_bill_lines(bill_id,position);
CREATE INDEX IF NOT EXISTS shut_hire_bill_lines_item ON shut_hire_bill_lines(item_id);
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('SHUT_HIRE_BILL:1','SHUT_HIRE_BILL',1,'[{"code":"PM","role":"PM","label":"Project Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance"},{"code":"PD","role":"PD","label":"Project Director","when":{"field":"amount","min":10000000},"reason":"Below ₹1 lakh"},{"code":"DIR","role":"DIR","label":"Director","when":{"field":"amount","min":100000000},"reason":"Below ₹10 lakh"}]',1,'2027-01-02','migration','2027-01-02','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,created_by,updated_at,updated_by) VALUES
('/shut/hire','Stores',14,'Shuttering hire and cost','shut.view','folder','ff.shut.p0519',1,38,'2027-01-02','migration','2027-01-02','migration') ON CONFLICT DO NOTHING;
