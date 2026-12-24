-- The accounts an approved document posts to. Finance uses the rules when postings start.
CREATE TABLE IF NOT EXISTS fin_posting_rules (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 event_name TEXT NOT NULL, name TEXT NOT NULL,
 debit_account_id TEXT NOT NULL REFERENCES fin_accounts(id), credit_account_id TEXT NOT NULL REFERENCES fin_accounts(id),
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','BLOCKED')),
 CHECK(debit_account_id<>credit_account_id)
);
CREATE INDEX IF NOT EXISTS fin_posting_rules_company ON fin_posting_rules(company_id);
CREATE UNIQUE INDEX IF NOT EXISTS fin_posting_rules_event ON fin_posting_rules(company_id,event_name) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_posting_rules_debit ON fin_posting_rules(debit_account_id);
CREATE INDEX IF NOT EXISTS fin_posting_rules_credit ON fin_posting_rules(credit_account_id);
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.fin.p2302:default:*','ff.fin.p2302','default','*',0,'20261224250000_fin_pages','2026-12-24','migration','2026-12-24','migration'),
('ff.fin.p2302:environment:development','ff.fin.p2302','environment','development',1,'20261224250000_fin_pages','2026-12-24','migration','2026-12-24','migration'),
('ff.fin.p2302:environment:test','ff.fin.p2302','environment','test',1,'20261224250000_fin_pages','2026-12-24','migration','2026-12-24','migration')
ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/finance/chart-of-accounts','Finance',11,'Chart of Accounts','fin.coa.view','folder','ff.mdm.p0605',1,19,'2026-12-24','2026-12-24','migration','migration'),
('/finance/accounts/account','Finance',11,'Account','fin.coa.view','folder','ff.mdm.p0605',0,20,'2026-12-24','2026-12-24','migration','migration'),
('/finance/cost-codes','Finance',11,'Cost Heads and Cost Codes','fin.coa.view','folder','ff.mdm.p0605',1,21,'2026-12-24','2026-12-24','migration','migration'),
('/finance/category-mapping','Finance',11,'Item Category Mapping','fin.coa.view','folder','ff.mdm.p0605',1,22,'2026-12-24','2026-12-24','migration','migration'),
('/finance/bank-accounts','Finance',11,'Company Bank Accounts','fin.bank.view','folder','ff.fin.p2304',1,24,'2026-12-24','2026-12-24','migration','migration'),
('/finance/gst-settings','Finance',11,'GST Settings','fin.gst_setting.view','folder','ff.fin.p2307',1,25,'2026-12-24','2026-12-24','migration','migration'),
('/finance/posting-rules','Finance',11,'Posting Rules','fin.posting_rule.view','folder','ff.fin.p2302',1,26,'2026-12-24','2026-12-24','migration','migration')
ON CONFLICT DO NOTHING;
