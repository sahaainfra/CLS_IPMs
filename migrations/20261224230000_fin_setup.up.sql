-- Finance masters: accounts, cost codes, mappings, bank accounts, GST settings and their change requests,
-- with the common masters TDS sections, currencies, banks and payment terms. Company level: no project_id.
CREATE TABLE IF NOT EXISTS mdm_banks (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 ifsc TEXT NOT NULL, bank TEXT NOT NULL, branch TEXT NOT NULL, city TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','BLOCKED'))
);
CREATE UNIQUE INDEX IF NOT EXISTS mdm_banks_ifsc_key ON mdm_banks(company_id,ifsc) WHERE deleted_at IS NULL;
CREATE TABLE IF NOT EXISTS fin_accounts (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL, name TEXT NOT NULL,
 level TEXT NOT NULL CHECK(level IN ('GROUP','SCHEDULE','ACCOUNT')), parent_id TEXT REFERENCES fin_accounts(id),
 kind TEXT NOT NULL CHECK(kind IN ('ASSET','LIABILITY','EQUITY','INCOME','EXPENSE')),
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','BLOCKED'))
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_accounts_code_key ON fin_accounts(company_id,code) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_accounts_parent_id_idx ON fin_accounts(parent_id);
CREATE TABLE IF NOT EXISTS fin_dimension_rules (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 account_id TEXT NOT NULL REFERENCES fin_accounts(id), dimension TEXT NOT NULL,
 rule TEXT NOT NULL CHECK(rule IN ('MANDATORY','OPTIONAL','NOT_ALLOWED'))
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_dimension_rules_account_id_dimension_key ON fin_dimension_rules(account_id,dimension) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_dimension_rules_company_id_idx ON fin_dimension_rules(company_id);
CREATE TABLE IF NOT EXISTS fin_cost_heads (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL, name TEXT NOT NULL, parent_id TEXT REFERENCES fin_cost_heads(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_cost_heads_code_key ON fin_cost_heads(company_id,code) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_cost_heads_parent_id_idx ON fin_cost_heads(parent_id);
CREATE TABLE IF NOT EXISTS fin_cost_codes (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL, name TEXT NOT NULL, head_id TEXT NOT NULL REFERENCES fin_cost_heads(id),
 account_id TEXT NOT NULL REFERENCES fin_accounts(id), description TEXT,
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','BLOCKED'))
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_cost_codes_code_key ON fin_cost_codes(company_id,code) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_cost_codes_head_id_idx ON fin_cost_codes(head_id);
CREATE INDEX IF NOT EXISTS fin_cost_codes_account_id_idx ON fin_cost_codes(account_id);
CREATE TABLE IF NOT EXISTS fin_category_mappings (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 category TEXT NOT NULL, name TEXT NOT NULL,
 inventory_account_id TEXT REFERENCES fin_accounts(id), expense_account_id TEXT NOT NULL REFERENCES fin_accounts(id),
 cost_code_id TEXT NOT NULL REFERENCES fin_cost_codes(id), match_words TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_category_mappings_category_key ON fin_category_mappings(company_id,category) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_category_mappings_inventory_account_id_idx ON fin_category_mappings(inventory_account_id);
CREATE INDEX IF NOT EXISTS fin_category_mappings_expense_account_id_idx ON fin_category_mappings(expense_account_id);
CREATE INDEX IF NOT EXISTS fin_category_mappings_cost_code_id_idx ON fin_category_mappings(cost_code_id);
CREATE TABLE IF NOT EXISTS fin_bank_accounts (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL, bank_id TEXT NOT NULL REFERENCES mdm_banks(id),
 account_type TEXT NOT NULL CHECK(account_type IN ('CURRENT','CASH_CREDIT','OVERDRAFT','DEPOSIT')),
 number_sealed TEXT NOT NULL, number_last4 TEXT NOT NULL CHECK(length(number_last4)=4),
 account_id TEXT NOT NULL REFERENCES fin_accounts(id), is_main INTEGER NOT NULL DEFAULT 0 CHECK(is_main IN (0,1)),
 projects TEXT NOT NULL DEFAULT '[]', state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','BLOCKED'))
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_bank_accounts_code_key ON fin_bank_accounts(company_id,code) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_bank_accounts_bank_id_idx ON fin_bank_accounts(bank_id);
CREATE INDEX IF NOT EXISTS fin_bank_accounts_account_id_idx ON fin_bank_accounts(account_id);
CREATE TABLE IF NOT EXISTS fin_gst_settings (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 gstin TEXT NOT NULL, state_name TEXT NOT NULL, address TEXT NOT NULL,
 projects TEXT NOT NULL DEFAULT '[]', works_gst_code TEXT NOT NULL,
 client_tds_projects TEXT NOT NULL DEFAULT '[]', effective_from TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','BLOCKED'))
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_gst_settings_gstin_key ON fin_gst_settings(company_id,gstin) WHERE deleted_at IS NULL;
CREATE TABLE IF NOT EXISTS fin_changes (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL, title TEXT NOT NULL, reason TEXT NOT NULL,
 filed_under TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'SUBMITTED'
 CHECK(state IN ('SUBMITTED','RETURNED','APPROVED','REJECTED','WITHDRAWN')), withdraw_reason TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_changes_reference_key ON fin_changes(company_id,reference) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_changes_state_idx ON fin_changes(company_id,state);
CREATE TABLE IF NOT EXISTS fin_change_items (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 change_id TEXT NOT NULL REFERENCES fin_changes(id), position INTEGER NOT NULL, kind TEXT NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('CREATE','UPDATE','DELETE')), record_key TEXT NOT NULL,
 old_values TEXT, new_values TEXT
);
CREATE INDEX IF NOT EXISTS fin_change_items_change_id_idx ON fin_change_items(change_id);
CREATE INDEX IF NOT EXISTS fin_change_items_kind_record_key_idx ON fin_change_items(company_id,kind,record_key);
CREATE TABLE IF NOT EXISTS mdm_tds_sections (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL, section TEXT NOT NULL, nature TEXT NOT NULL,
 law TEXT NOT NULL DEFAULT 'INCOME_TAX' CHECK(law IN ('INCOME_TAX','GST')),
 individual_milli INTEGER NOT NULL CHECK(individual_milli BETWEEN 0 AND 100000),
 other_milli INTEGER NOT NULL CHECK(other_milli BETWEEN 0 AND 100000),
 threshold_paise INTEGER CHECK(threshold_paise>0), effective_from TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','BLOCKED'))
);
CREATE UNIQUE INDEX IF NOT EXISTS mdm_tds_sections_code_effective_from_key ON mdm_tds_sections(company_id,code,effective_from) WHERE deleted_at IS NULL;
CREATE TABLE IF NOT EXISTS mdm_currencies (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL, name TEXT NOT NULL, is_base INTEGER NOT NULL DEFAULT 0 CHECK(is_base IN (0,1)),
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','BLOCKED'))
);
CREATE UNIQUE INDEX IF NOT EXISTS mdm_currencies_code_key ON mdm_currencies(company_id,code) WHERE deleted_at IS NULL;
CREATE TABLE IF NOT EXISTS mdm_exchange_rates (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 currency_id TEXT NOT NULL REFERENCES mdm_currencies(id), rate_on TEXT NOT NULL,
 rate_paise INTEGER NOT NULL CHECK(rate_paise>0), source TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS mdm_exchange_rates_currency_id_rate_on_key ON mdm_exchange_rates(currency_id,rate_on) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS mdm_exchange_rates_company_id_idx ON mdm_exchange_rates(company_id);
CREATE TABLE IF NOT EXISTS mdm_payment_terms (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL, name TEXT NOT NULL,
 days INTEGER CHECK(days BETWEEN 0 AND 3650),
 from_event TEXT NOT NULL CHECK(from_event IN ('GOODS_RECEIVED','CERTIFICATION','INVOICE','GUARANTEE','DEFECTS_PERIOD')),
 advance_milli INTEGER NOT NULL DEFAULT 0 CHECK(advance_milli BETWEEN 0 AND 100000),
 retention_milli INTEGER NOT NULL DEFAULT 0 CHECK(retention_milli BETWEEN 0 AND 100000),
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','BLOCKED'))
);
CREATE UNIQUE INDEX IF NOT EXISTS mdm_payment_terms_code_key ON mdm_payment_terms(company_id,code) WHERE deleted_at IS NULL;
-- A cost code mapping revision follows each line of the budget it was copied from.
ALTER TABLE bud_lines ADD COLUMN source_line_id TEXT;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.mdm.p0605:default:*','ff.mdm.p0605','default','*',0,'20261224230000_fin_setup','2026-12-24','migration','2026-12-24','migration'),
('ff.mdm.p0605:environment:development','ff.mdm.p0605','environment','development',1,'20261224230000_fin_setup','2026-12-24','migration','2026-12-24','migration'),
('ff.mdm.p0605:environment:test','ff.mdm.p0605','environment','test',1,'20261224230000_fin_setup','2026-12-24','migration','2026-12-24','migration'),
('ff.fin.p2304:default:*','ff.fin.p2304','default','*',0,'20261224230000_fin_setup','2026-12-24','migration','2026-12-24','migration'),
('ff.fin.p2304:environment:development','ff.fin.p2304','environment','development',1,'20261224230000_fin_setup','2026-12-24','migration','2026-12-24','migration'),
('ff.fin.p2304:environment:test','ff.fin.p2304','environment','test',1,'20261224230000_fin_setup','2026-12-24','migration','2026-12-24','migration'),
('ff.fin.p2307:default:*','ff.fin.p2307','default','*',0,'20261224230000_fin_setup','2026-12-24','migration','2026-12-24','migration'),
('ff.fin.p2307:environment:development','ff.fin.p2307','environment','development',1,'20261224230000_fin_setup','2026-12-24','migration','2026-12-24','migration'),
('ff.fin.p2307:environment:test','ff.fin.p2307','environment','test',1,'20261224230000_fin_setup','2026-12-24','migration','2026-12-24','migration')
ON CONFLICT DO NOTHING;
