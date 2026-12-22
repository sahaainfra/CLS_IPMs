CREATE TABLE IF NOT EXISTS ctr_milestones (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 contract_id TEXT NOT NULL REFERENCES proj_contracts(id), code TEXT NOT NULL, amount_paise INTEGER NOT NULL CHECK(amount_paise>=0),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code), UNIQUE(company_id,project_id,contract_id,code)
);
CREATE INDEX IF NOT EXISTS ctr_milestones_company_id_idx ON ctr_milestones(company_id);
CREATE INDEX IF NOT EXISTS ctr_milestones_project_id_idx ON ctr_milestones(project_id);
CREATE INDEX IF NOT EXISTS ctr_milestones_contract_id_idx ON ctr_milestones(contract_id);
CREATE TABLE IF NOT EXISTS proj_milestone_tracking (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 record_id TEXT NOT NULL REFERENCES proj_records(id), ctr_milestone_id TEXT REFERENCES ctr_milestones(id),
 stage_code TEXT, note TEXT, actual_paise INTEGER, value_source TEXT NOT NULL DEFAULT 'WORK' CHECK(value_source IN ('WORK','BILLED')),
 late_notified_on TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code), UNIQUE(company_id,record_id)
);
CREATE INDEX IF NOT EXISTS proj_milestone_tracking_company_id_idx ON proj_milestone_tracking(company_id);
CREATE INDEX IF NOT EXISTS proj_milestone_tracking_project_id_idx ON proj_milestone_tracking(project_id);
CREATE INDEX IF NOT EXISTS proj_milestone_tracking_record_id_idx ON proj_milestone_tracking(record_id);
CREATE INDEX IF NOT EXISTS proj_milestone_tracking_ctr_milestone_id_idx ON proj_milestone_tracking(ctr_milestone_id);
CREATE TABLE IF NOT EXISTS proj_milestone_dates (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 record_id TEXT NOT NULL REFERENCES proj_records(id), previous_on TEXT NOT NULL, planned_on TEXT NOT NULL,
 reason TEXT NOT NULL, eot_id TEXT REFERENCES proj_eot(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS proj_milestone_dates_company_id_idx ON proj_milestone_dates(company_id);
CREATE INDEX IF NOT EXISTS proj_milestone_dates_project_id_idx ON proj_milestone_dates(project_id);
CREATE INDEX IF NOT EXISTS proj_milestone_dates_record_id_idx ON proj_milestone_dates(record_id);
CREATE INDEX IF NOT EXISTS proj_milestone_dates_eot_id_idx ON proj_milestone_dates(eot_id);
CREATE TABLE IF NOT EXISTS proj_milestone_money (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 record_id TEXT NOT NULL REFERENCES proj_records(id), bill TEXT NOT NULL, withheld_paise INTEGER NOT NULL DEFAULT 0 CHECK(withheld_paise>=0),
 released_paise INTEGER NOT NULL DEFAULT 0 CHECK(released_paise>=0), posted_on TEXT NOT NULL, reason TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code), UNIQUE(company_id,record_id,bill),
 CHECK((withheld_paise>0 AND released_paise=0) OR (released_paise>0 AND withheld_paise=0))
);
CREATE INDEX IF NOT EXISTS proj_milestone_money_company_id_idx ON proj_milestone_money(company_id);
CREATE INDEX IF NOT EXISTS proj_milestone_money_project_id_idx ON proj_milestone_money(project_id);
CREATE INDEX IF NOT EXISTS proj_milestone_money_record_id_idx ON proj_milestone_money(record_id);
