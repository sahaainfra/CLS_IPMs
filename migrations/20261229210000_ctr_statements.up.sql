-- ERP-078: the letter that asks a subcontractor to confirm the balance, with
-- the figures as they stood when it was made, its link and its answer.
CREATE TABLE IF NOT EXISTS ctr_balance_confirmations (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 subcontractor_id TEXT NOT NULL REFERENCES ctr_subcontractors(id),
 source TEXT NOT NULL DEFAULT 'HAND' CHECK(source IN ('HAND','RUN')),
 period_from TEXT NOT NULL,
 as_of TEXT NOT NULL,
 balance_paise INTEGER NOT NULL,
 retention_paise INTEGER NOT NULL DEFAULT 0,
 security_paise INTEGER NOT NULL DEFAULT 0,
 advance_paise INTEGER NOT NULL DEFAULT 0,
 figures_json TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'MADE' CHECK(state IN ('MADE','SENT','AGREED','NOT_AGREED')),
 contact TEXT,
 channel TEXT CHECK(channel IN ('email','sms')),
 masked_to TEXT,
 sent_by TEXT,
 sent_at TEXT,
 link_check TEXT,
 link_until TEXT,
 code_check TEXT,
 code_at TEXT,
 codes INTEGER NOT NULL DEFAULT 0,
 attempts INTEGER NOT NULL DEFAULT 0,
 answered_by TEXT,
 answered_at TEXT,
 answer_paise INTEGER,
 answer_words TEXT,
 note_state TEXT CHECK(note_state IN ('OPEN','CLOSED')),
 note_words TEXT,
 note_by TEXT,
 note_at TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ctr_balance_confirmations_list_idx ON ctr_balance_confirmations(company_id,project_id,as_of);
CREATE INDEX IF NOT EXISTS ctr_balance_confirmations_project_idx ON ctr_balance_confirmations(project_id);
CREATE INDEX IF NOT EXISTS ctr_balance_confirmations_firm_idx ON ctr_balance_confirmations(subcontractor_id);
CREATE UNIQUE INDEX IF NOT EXISTS ctr_balance_confirmations_link_idx ON ctr_balance_confirmations(link_check) WHERE link_check IS NOT NULL;
-- A run makes one letter for each subcontractor and day.
CREATE UNIQUE INDEX IF NOT EXISTS ctr_balance_confirmations_run_idx ON ctr_balance_confirmations(company_id,project_id,subcontractor_id,as_of) WHERE source='RUN' AND deleted_at IS NULL;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/statements',group_name,group_order,'Subcontractor statements','ctr.statement.view','folder','ff.ctr.p1717',1,53,'2026-12-29','2026-12-29','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/balance-confirmations',group_name,group_order,'Balance confirmations','ctr.statement.view','folder','ff.ctr.p1717',1,54,'2026-12-29','2026-12-29','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
