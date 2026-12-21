CREATE TABLE IF NOT EXISTS plant_rent_rules (
 id TEXT PRIMARY KEY REFERENCES plant_actions(id), company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 paid_idle INTEGER NOT NULL CHECK(paid_idle IN (0,1)), paid_breakdown INTEGER NOT NULL CHECK(paid_breakdown IN (0,1)),
 minimum_milli INTEGER NOT NULL CHECK(minimum_milli>=0), mobilisation_paise INTEGER NOT NULL CHECK(mobilisation_paise>=0),
 deductions_paise INTEGER NOT NULL CHECK(deductions_paise>=0)
);
CREATE INDEX IF NOT EXISTS plant_rent_rules_company ON plant_rent_rules(company_id);
CREATE TABLE IF NOT EXISTS plant_hire_rates (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 agreement_id TEXT NOT NULL REFERENCES plant_actions(id), effective_from TEXT NOT NULL,
 rate_paise INTEGER NOT NULL CHECK(rate_paise>0)
);
CREATE UNIQUE INDEX IF NOT EXISTS plant_hire_rates_date ON plant_hire_rates(agreement_id,effective_from) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS plant_hire_rates_company ON plant_hire_rates(company_id,agreement_id);
CREATE INDEX IF NOT EXISTS plant_hire_rates_agreement ON plant_hire_rates(agreement_id);
CREATE TABLE IF NOT EXISTS plant_rent_drafts (
 id TEXT PRIMARY KEY REFERENCES plant_actions(id), company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 agreement_id TEXT NOT NULL REFERENCES plant_actions(id), period TEXT NOT NULL, calculation TEXT NOT NULL,
 UNIQUE(agreement_id,period)
);
CREATE INDEX IF NOT EXISTS plant_rent_drafts_company ON plant_rent_drafts(company_id,period);
UPDATE ui_navigation_entries SET label='Rent draft' WHERE id='/plant/hire-bill';
