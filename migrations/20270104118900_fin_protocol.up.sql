-- The approval protocol of Accounts (Step 23, ERP-189): the dated limits of its chains, the written acceptance of a
-- conflict of duties, and a stand-in that counts for one kind of paper.
CREATE TABLE IF NOT EXISTS fin_protocol_limits (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 -- The chain and the step of the approval engine, such as FIN_VOUCHER:CFO.
 code TEXT NOT NULL, amount_paise INTEGER NOT NULL CHECK(amount_paise>0), effective_from TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','BLOCKED'))
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_protocol_limits_key ON fin_protocol_limits(company_id,code,effective_from) WHERE deleted_at IS NULL;
-- What a Director accepted: the person, the pair and the roles that the person held then. A new role asks again.
CREATE TABLE IF NOT EXISTS fin_sod_acceptances (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 user_id TEXT NOT NULL REFERENCES iam_users(id), pair TEXT NOT NULL CHECK(pair IN ('PAYMENT','BANK','PERIOD')),
 roles TEXT NOT NULL CHECK(json_valid(roles)), reason TEXT NOT NULL CHECK(length(trim(reason))>0),
 accepted_by TEXT NOT NULL REFERENCES iam_users(id), accepted_on TEXT NOT NULL,
 CHECK(accepted_by<>user_id)
);
CREATE INDEX IF NOT EXISTS fin_sod_acceptances_user ON fin_sod_acceptances(company_id,user_id,pair);
CREATE INDEX IF NOT EXISTS fin_sod_acceptances_user_id_idx ON fin_sod_acceptances(user_id);
CREATE INDEX IF NOT EXISTS fin_sod_acceptances_accepted_by_idx ON fin_sod_acceptances(accepted_by);
-- A stand-in may count for one kind of paper only. Empty: for every paper, as before.
ALTER TABLE wf_delegations ADD COLUMN doc_type TEXT;
-- The chains of the money papers that later prompts of Accounts build. `cfo` is read from the dated limits.
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('FIN_IMPREST:1','FIN_IMPREST',1,'[{"code": "PM", "role": "PM", "label": "Project Manager"}, {"code": "ACCMGR", "role": "ACCMGR", "label": "Accounts Manager"}]',1,'2027-01-04','migration','2027-01-04','migration'),
('FIN_CLIENT_CREDIT:1','FIN_CLIENT_CREDIT',1,'[{"code": "ACCMGR", "role": "ACCMGR", "label": "Accounts Manager"}, {"code": "CFO", "role": "CFO", "label": "CFO", "when": {"field": "cfo", "equals": true}, "reason": "Below the limit of the CFO"}]',1,'2027-01-04','migration','2027-01-04','migration'),
('FIN_WRITE_OFF:1','FIN_WRITE_OFF',1,'[{"code": "CFO", "role": "CFO", "label": "CFO"}, {"code": "DIR", "role": "DIR", "label": "Director"}]',1,'2027-01-04','migration','2027-01-04','migration'),
('FIN_REVENUE:1','FIN_REVENUE',1,'[{"code": "ACCMGR", "role": "ACCMGR", "label": "Accounts Manager"}, {"code": "CFO", "role": "CFO", "label": "CFO"}]',1,'2027-01-04','migration','2027-01-04','migration'),
('FIN_PERIOD_CLOSE:1','FIN_PERIOD_CLOSE',1,'[{"code": "CFO", "role": "CFO", "label": "CFO"}]',1,'2027-01-04','migration','2027-01-04','migration'),
('FIN_PERIOD_REOPEN:1','FIN_PERIOD_REOPEN',1,'[{"code": "CFO", "role": "CFO", "label": "CFO"}, {"code": "DIR", "role": "DIR", "label": "Director"}]',1,'2027-01-04','migration','2027-01-04','migration'),
('FIN_BANK_LETTER:1','FIN_BANK_LETTER',1,'[{"code": "CFO", "role": "CFO", "label": "CFO"}]',1,'2027-01-04','migration','2027-01-04','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/finance/settings/protocol','Accounts',11,'Approval protocol of Accounts','fin.protocol.view','settings','ff.fin.p2348',1,61,'2027-01-04','2027-01-04','migration','migration') ON CONFLICT DO NOTHING;
