CREATE TABLE IF NOT EXISTS pay_statement_details (
 id TEXT PRIMARY KEY REFERENCES pay_lines(id), company_id TEXT NOT NULL REFERENCES core_companies(id),
 state_code TEXT NOT NULL, pf_wages INTEGER NOT NULL, eps INTEGER NOT NULL,
 esi_wages INTEGER NOT NULL, esi_limit INTEGER NOT NULL, taxable INTEGER NOT NULL, lop_amount INTEGER NOT NULL,
 bank_name TEXT, account_tail TEXT CHECK(length(account_tail)=4), ifsc TEXT, batch_no TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS pay_statement_company ON pay_statement_details(company_id);
CREATE TABLE IF NOT EXISTS pay_components (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 code TEXT NOT NULL, name TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>=0), effective_on TEXT NOT NULL,
 request_key TEXT NOT NULL, input_json TEXT NOT NULL, created_at TEXT NOT NULL, created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code), UNIQUE(company_id,created_by,request_key)
);
CREATE INDEX IF NOT EXISTS pay_component_scope ON pay_components(project_id,company_id,code);
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
VALUES
('/payroll/runs','Payroll',12,'Payroll runs','pay.run.view','folder','ff.pay.p2402',1,21,'2026-12-20','2026-12-20','migration','migration'),
('/payroll/components','Payroll',12,'Pay components','pay.component.view','folder','ff.pay.p2402',1,22,'2026-12-20','2026-12-20','migration','migration'),
('/payroll/warnings','Payroll',12,'Payroll warnings','pay.report.cost','folder','ff.pay.p2402',1,23,'2026-12-20','2026-12-20','migration','migration'),
('/payroll/my-payslips','Payroll',12,'My payslips','pay.payslip.own','folder','ff.pay.p2402',1,24,'2026-12-20','2026-12-20','migration','migration'),
('/payroll/wage-register','Payroll',12,'Wage register and muster roll','pay.report.cost','folder','ff.pay.p2402',0,25,'2026-12-20','2026-12-20','migration','migration'),
('/payroll/pf','Payroll',12,'PF statement','pay.report.statutory','folder','ff.pay.p2402',0,26,'2026-12-20','2026-12-20','migration','migration'),
('/payroll/esi','Payroll',12,'ESI statement','pay.report.statutory','folder','ff.pay.p2402',0,27,'2026-12-20','2026-12-20','migration','migration'),
('/payroll/pt','Payroll',12,'Professional tax','pay.report.statutory','folder','ff.pay.p2402',0,28,'2026-12-20','2026-12-20','migration','migration'),
('/payroll/tds','Payroll',12,'TDS and Form 16','pay.report.statutory','folder','ff.pay.p2402',0,29,'2026-12-20','2026-12-20','migration','migration'),
('/payroll/bank-transfer','Payroll',12,'Bank transfer list','pay.report.bank','folder','ff.pay.p2402',0,30,'2026-12-20','2026-12-20','migration','migration'),
('/payroll/cash-pay','Payroll',12,'Cash pay list','pay.report.bank','folder','ff.pay.p2402',0,31,'2026-12-20','2026-12-20','migration','migration'),
('/payroll/no-bank','Payroll',12,'No bank account','pay.report.bank','folder','ff.pay.p2402',0,32,'2026-12-20','2026-12-20','migration','migration'),
('/payroll/attendance-vs-pay','Payroll',12,'Attendance against pay','pay.report.statutory','folder','ff.pay.p2402',0,33,'2026-12-20','2026-12-20','migration','migration'),
('/payroll/lop','Payroll',12,'Loss of pay days','pay.report.statutory','folder','ff.pay.p2402',0,34,'2026-12-20','2026-12-20','migration','migration'),
('/payroll/overtime','Payroll',12,'Overtime register','pay.report.statutory','folder','ff.pay.p2402',0,35,'2026-12-20','2026-12-20','migration','migration') ON CONFLICT DO NOTHING;
