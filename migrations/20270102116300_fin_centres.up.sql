-- Cost centres and profit centres (Step 23, ERP-163): the month of an own machine on a project, and the cost that moves
-- from one project to another. The centres themselves are the projects, the works, the machines, the concrete plants and
-- the departments that are there already; the journal line keeps its centre.
CREATE TABLE IF NOT EXISTS fin_machine_charges (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 number TEXT NOT NULL, machine_id TEXT NOT NULL REFERENCES plant_machines(id),
 month TEXT NOT NULL CHECK(month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
 -- The approved cost sheets of Machinery: the hours of this month, and the rate of the last month before it.
 sheet_id TEXT NOT NULL REFERENCES plant_actions(id), rate_sheet_id TEXT NOT NULL REFERENCES plant_actions(id),
 meter TEXT NOT NULL CHECK(meter IN ('HOUR','KM')),
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0), rate_paise INTEGER NOT NULL CHECK(rate_paise>0),
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_machine_charges_sheet_key ON fin_machine_charges(sheet_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_machine_charges_machine_id_idx ON fin_machine_charges(machine_id,month);
CREATE INDEX IF NOT EXISTS fin_machine_charges_rate_sheet_id_idx ON fin_machine_charges(rate_sheet_id);
CREATE INDEX IF NOT EXISTS fin_machine_charges_project ON fin_machine_charges(company_id,project_id,month);
CREATE INDEX IF NOT EXISTS fin_machine_charges_project_id_idx ON fin_machine_charges(project_id);
CREATE TABLE IF NOT EXISTS fin_centre_transfers (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 number TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('MACHINE','STAFF')),
 state TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK(state IN ('SUBMITTED','RETURNED','APPROVED','REJECTED','WITHDRAWN')),
 to_project_id TEXT NOT NULL, month TEXT NOT NULL CHECK(month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
 machine_id TEXT REFERENCES plant_machines(id), person TEXT,
 wbs_code TEXT NOT NULL, to_wbs_code TEXT NOT NULL, cost_code TEXT NOT NULL,
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0), reason TEXT NOT NULL,
 CHECK(project_id<>to_project_id), CHECK((kind='MACHINE')=(machine_id IS NOT NULL)), CHECK((kind='STAFF')=(person IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 FOREIGN KEY(company_id,to_project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_centre_transfers_number_key ON fin_centre_transfers(company_id,number);
CREATE INDEX IF NOT EXISTS fin_centre_transfers_project ON fin_centre_transfers(company_id,project_id,month);
CREATE INDEX IF NOT EXISTS fin_centre_transfers_project_id_idx ON fin_centre_transfers(project_id);
CREATE INDEX IF NOT EXISTS fin_centre_transfers_to_project_id_idx ON fin_centre_transfers(company_id,to_project_id);
CREATE INDEX IF NOT EXISTS fin_centre_transfers_machine_id_idx ON fin_centre_transfers(machine_id);
CREATE INDEX IF NOT EXISTS fin_journal_lines_centre ON fin_journal_lines(company_id,profit_centre) WHERE profit_centre IS NOT NULL;
-- The rule and each run that share the head office cost end with the CFO. Papers that are on their way keep their steps.
UPDATE wf_definitions SET active=0,updated_at='2027-01-02',updated_by='migration' WHERE chain='BUD_POLICY' AND company_id IS NULL;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('BUD_POLICY:3','BUD_POLICY',3,'[{"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance"}, {"code": "PD", "role": "PD", "label": "Project Director"}, {"code": "CFO", "role": "CFO", "label": "CFO", "when": {"field": "sharing", "equals": true}, "reason": "Only the sharing of the head office cost"}]',1,'2027-01-02','migration','2027-01-02','migration'),
('FIN_CENTRE_TRANSFER:1','FIN_CENTRE_TRANSFER',1,'[{"code": "ACCMGR", "role": "ACCMGR", "label": "Accounts Manager", "when": {"field": "makerRole", "except": "ACCMGR"}, "reason": "The Accounts Manager made the paper"}, {"code": "CFO", "role": "CFO", "label": "CFO"}]',1,'2027-01-02','migration','2027-01-02','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/finance/cost-centres','Accounts',11,'Cost centres','fin.centre.view','folder','ff.fin.p2322',1,25,'2027-01-02','2027-01-02','migration','migration'),
('/finance/profit-centres','Accounts',11,'Profit centres','fin.centre.view','folder','ff.fin.p2322',1,26,'2027-01-02','2027-01-02','migration','migration'),
('/finance/overheads','Accounts',11,'Head office cost','fin.centre.view','folder','ff.fin.p2322',1,27,'2027-01-02','2027-01-02','migration','migration') ON CONFLICT DO NOTHING;
