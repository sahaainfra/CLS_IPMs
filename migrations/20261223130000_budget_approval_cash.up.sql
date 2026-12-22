ALTER TABLE bud_documents ADD COLUMN reason_type TEXT;
ALTER TABLE bud_phases ADD COLUMN line_amounts TEXT;
CREATE TABLE IF NOT EXISTS bud_reason_codes (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL,name TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,UNIQUE(company_id,code)
);
CREATE INDEX IF NOT EXISTS bud_reason_codes_scope ON bud_reason_codes(company_id);
CREATE TABLE IF NOT EXISTS bud_billing_plan (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 project_id TEXT NOT NULL,budget_id TEXT NOT NULL REFERENCES bud_documents(id),month TEXT NOT NULL,billing_paise INTEGER NOT NULL,receipt_paise INTEGER NOT NULL,UNIQUE(budget_id,month)
);
CREATE INDEX IF NOT EXISTS bud_billing_plan_scope ON bud_billing_plan(company_id);
CREATE INDEX IF NOT EXISTS bud_billing_plan_budget_id ON bud_billing_plan(budget_id);
CREATE TABLE IF NOT EXISTS bud_payment_lags (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 project_id TEXT NOT NULL,resource_type TEXT NOT NULL,term TEXT NOT NULL,days INTEGER NOT NULL CHECK(days BETWEEN 0 AND 365),UNIQUE(company_id,project_id,resource_type,term)
);
CREATE INDEX IF NOT EXISTS bud_payment_lags_scope ON bud_payment_lags(company_id);
CREATE INDEX IF NOT EXISTS bud_payment_lags_project_id ON bud_payment_lags(project_id);
INSERT INTO bud_reason_codes(id,company_id,code,name,created_at,created_by,updated_at,updated_by) SELECT id||':bud:VARIATION',id,'VARIATION','Variation','2026-12-23','migration','2026-12-23','migration' FROM core_companies WHERE deleted_at IS NULL ON CONFLICT DO NOTHING;
INSERT INTO bud_reason_codes(id,company_id,code,name,created_at,created_by,updated_at,updated_by) SELECT id||':bud:SCOPE_CHANGE',id,'SCOPE_CHANGE','Scope change','2026-12-23','migration','2026-12-23','migration' FROM core_companies WHERE deleted_at IS NULL ON CONFLICT DO NOTHING;
INSERT INTO bud_reason_codes(id,company_id,code,name,created_at,created_by,updated_at,updated_by) SELECT id||':bud:RATE_ESCALATION',id,'RATE_ESCALATION','Rate escalation','2026-12-23','migration','2026-12-23','migration' FROM core_companies WHERE deleted_at IS NULL ON CONFLICT DO NOTHING;
INSERT INTO bud_reason_codes(id,company_id,code,name,created_at,created_by,updated_at,updated_by) SELECT id||':bud:RE_ESTIMATE',id,'RE_ESTIMATE','Re-estimate','2026-12-23','migration','2026-12-23','migration' FROM core_companies WHERE deleted_at IS NULL ON CONFLICT DO NOTHING;
INSERT INTO bud_reason_codes(id,company_id,code,name,created_at,created_by,updated_at,updated_by) SELECT id||':bud:TRANSFER_BETWEEN_LINES',id,'TRANSFER_BETWEEN_LINES','Transfer between lines','2026-12-23','migration','2026-12-23','migration' FROM core_companies WHERE deleted_at IS NULL ON CONFLICT DO NOTHING;
INSERT INTO bud_reason_codes(id,company_id,code,name,created_at,created_by,updated_at,updated_by) SELECT id||':bud:RISK_REALISED',id,'RISK_REALISED','Risk realised','2026-12-23','migration','2026-12-23','migration' FROM core_companies WHERE deleted_at IS NULL ON CONFLICT DO NOTHING;
INSERT INTO bud_reason_codes(id,company_id,code,name,created_at,created_by,updated_at,updated_by) SELECT id||':bud:COST_CODE_MAPPING',id,'COST_CODE_MAPPING','Cost code mapping','2026-12-23','migration','2026-12-23','migration' FROM core_companies WHERE deleted_at IS NULL ON CONFLICT DO NOTHING;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES ('BUD_CHANGE:3','BUD_CHANGE',3,'[{"code": "PCMGR", "role": "PCMGR", "label": "Project Control Manager"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "amountChange", "min": 201}, "reason": "Up to 2 %"}, {"code": "DIR", "role": "DIR", "label": "Director", "when": {"field": "amountChange", "min": 501}, "reason": "Up to 5 %"}]',0,'2026-12-23','migration','2026-12-23','migration') ON CONFLICT DO NOTHING;
