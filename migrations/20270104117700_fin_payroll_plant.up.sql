-- Payroll, machinery and the concrete plant in the books (Step 23, ERP-177).
-- The work (WBS) of a shift of a machine, and the work of a hire bill for the hours whose shift names none.
ALTER TABLE plant_shift_details ADD COLUMN wbs_code TEXT;
ALTER TABLE plant_actions ADD COLUMN wbs_code TEXT;
-- The month of an own machine by the works of its shifts: [{"wbs","paise"}]. Empty: the project alone.
ALTER TABLE fin_machine_charges ADD COLUMN works_json TEXT NOT NULL DEFAULT '[]';
-- A load of concrete that a site received, charged once at the cost of 1 m³ of the last closed month of its plant.
CREATE TABLE IF NOT EXISTS fin_concrete_charges (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 number TEXT NOT NULL, ticket_id TEXT NOT NULL REFERENCES rmc_tickets(id), plant_id TEXT NOT NULL REFERENCES rmc_plants(id),
 day TEXT NOT NULL CHECK(day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'), grade TEXT NOT NULL,
 rate_month TEXT NOT NULL CHECK(rate_month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0), rate_paise INTEGER NOT NULL CHECK(rate_paise>0),
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0), works_json TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_concrete_charges_ticket_key ON fin_concrete_charges(ticket_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_concrete_charges_plant_id_idx ON fin_concrete_charges(plant_id,day);
CREATE INDEX IF NOT EXISTS fin_concrete_charges_project ON fin_concrete_charges(company_id,project_id,day);
CREATE INDEX IF NOT EXISTS fin_concrete_charges_project_id_idx ON fin_concrete_charges(project_id);
-- What the company pays above the salaries of an approved payroll register: PF, ESI, other, and what it sets aside.
CREATE TABLE IF NOT EXISTS fin_payroll_shares (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 number TEXT NOT NULL, run_id TEXT NOT NULL REFERENCES pay_runs(id),
 month TEXT NOT NULL CHECK(month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
 pf_paise INTEGER NOT NULL CHECK(pf_paise>=0), esi_paise INTEGER NOT NULL CHECK(esi_paise>=0), other_paise INTEGER NOT NULL CHECK(other_paise>=0),
 gratuity_paise INTEGER NOT NULL DEFAULT 0 CHECK(gratuity_paise>=0), leave_paise INTEGER NOT NULL DEFAULT 0 CHECK(leave_paise>=0),
 bonus_paise INTEGER NOT NULL DEFAULT 0 CHECK(bonus_paise>=0),
 amount_paise INTEGER NOT NULL CHECK(amount_paise=pf_paise+esi_paise+other_paise+gratuity_paise+leave_paise+bonus_paise AND amount_paise>0),
 -- The same by project, from the days that each person was deployed there.
 projects_json TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_payroll_shares_run_key ON fin_payroll_shares(run_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_payroll_shares_project ON fin_payroll_shares(company_id,project_id,month);
CREATE INDEX IF NOT EXISTS fin_payroll_shares_project_id_idx ON fin_payroll_shares(project_id);
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/finance/payroll-plant','Accounts',11,'Payroll and plant in the books','fin.ledger.view','folder','ff.fin.p2336',1,28,'2027-01-04','2027-01-04','migration','migration') ON CONFLICT DO NOTHING;
