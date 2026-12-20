CREATE TABLE IF NOT EXISTS pay_documents (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 project_id TEXT NOT NULL,doc_no TEXT NOT NULL,kind TEXT NOT NULL,title TEXT NOT NULL,
 effective_on TEXT NOT NULL,details TEXT NOT NULL,amount_paise BIGINT CHECK(amount_paise>=0),
 state TEXT NOT NULL,source_id TEXT,UNIQUE(company_id,doc_no),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS pay_documents_scope ON pay_documents(project_id,company_id,kind,effective_on);
CREATE UNIQUE INDEX IF NOT EXISTS pay_single_source ON pay_documents(company_id,kind,source_id) WHERE source_id IS NOT NULL AND deleted_at IS NULL AND state NOT IN ('REJECTED','WITHDRAWN');
INSERT OR IGNORE INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by)
VALUES('PAY_REVIEW:1','PAY_REVIEW',1,'[{"code":"HRMGR","role":"HRMGR","label":"HR Manager","when":{"field":"makerRole","except":"HRMGR"}},{"code":"DIR","role":"DIR","label":"Director"}]',1,'2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,created_by,updated_at,updated_by) VALUES('/payroll/components','Payroll',12,'Pay Components & Salary Structures','pay.payroll.view','folder','ff.pay.p0801',1,20,'2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,created_by,updated_at,updated_by) VALUES('/payroll/assignments','Payroll',12,'Employee Pay Assignments & Revisions','pay.payroll.view','folder','ff.pay.p0801',1,21,'2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,created_by,updated_at,updated_by) VALUES('/payroll/statutory','Payroll',12,'Statutory Parameters','pay.payroll.view','folder','ff.pay.p0801',1,22,'2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,created_by,updated_at,updated_by) VALUES('/payroll/calendar','Payroll',12,'Payroll Calendar','pay.payroll.view','folder','ff.pay.p0801',1,23,'2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,created_by,updated_at,updated_by) VALUES('/payroll/runs','Payroll',12,'Payroll Run','pay.payroll.view','folder','ff.pay.p0801',1,24,'2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,created_by,updated_at,updated_by) VALUES('/payroll/register','Payroll',12,'Payroll Register & Variance','pay.payroll.view','folder','ff.pay.p0801',1,25,'2026-12-20','migration','2026-12-20','migration');
