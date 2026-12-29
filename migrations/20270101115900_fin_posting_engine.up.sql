-- The posting engine (Step 23, ERP-159): the general journal with its lines, the first day and the lines of a posting
-- rule, the result of every event of the posting queue, and the replays of a rule.
ALTER TABLE fin_posting_rules ADD COLUMN lines TEXT CHECK(lines IS NULL OR json_valid(lines));
ALTER TABLE fin_posting_rules ADD COLUMN effective_from TEXT;
-- One journal for one paper. Written by src/server/modules/fin/journals.js only. `source_key` is the paper as the engine
-- knows it; `posting_no` grows only when a journal was reversed and the paper is posted again.
CREATE TABLE IF NOT EXISTS fin_journals (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 number TEXT NOT NULL,
 voucher_type TEXT NOT NULL DEFAULT 'JV',
 kind TEXT NOT NULL,
 posting_date TEXT NOT NULL,
 module TEXT NOT NULL,
 source_type TEXT NOT NULL, source_id TEXT NOT NULL, source_no TEXT NOT NULL, source_key TEXT NOT NULL,
 posting_no INTEGER NOT NULL DEFAULT 1 CHECK(posting_no>0),
 narration TEXT NOT NULL,
 rules TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(rules)),
 debit_paise INTEGER NOT NULL CHECK(debit_paise>0),
 credit_paise INTEGER NOT NULL,
 line_count INTEGER NOT NULL CHECK(line_count>1),
 reverses_id TEXT REFERENCES fin_journals(id),
 reason TEXT,
 CHECK(debit_paise=credit_paise),
 CHECK((kind='REVERSAL')=(reverses_id IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_journals_number_key ON fin_journals(company_id,number);
CREATE UNIQUE INDEX IF NOT EXISTS fin_journals_source_key ON fin_journals(company_id,source_key,kind,posting_no);
CREATE UNIQUE INDEX IF NOT EXISTS fin_journals_reverses_id_key ON fin_journals(reverses_id) WHERE reverses_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS fin_journals_day ON fin_journals(company_id,posting_date,number);
CREATE INDEX IF NOT EXISTS fin_journals_project ON fin_journals(project_id,posting_date);
CREATE INDEX IF NOT EXISTS fin_journals_paper ON fin_journals(company_id,source_type,source_id);
CREATE TABLE IF NOT EXISTS fin_journal_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 journal_id TEXT NOT NULL REFERENCES fin_journals(id), line_no INTEGER NOT NULL CHECK(line_no>0),
 account_id TEXT NOT NULL REFERENCES fin_accounts(id),
 debit_paise INTEGER NOT NULL DEFAULT 0 CHECK(debit_paise>=0),
 credit_paise INTEGER NOT NULL DEFAULT 0 CHECK(credit_paise>=0),
 rule_side TEXT NOT NULL CHECK(rule_side IN ('DR','CR')),
 event_name TEXT, figure TEXT,
 wbs_code TEXT, cost_code TEXT, budget_line_id TEXT, cost_centre TEXT, profit_centre TEXT, branch TEXT, site TEXT,
 department TEXT, employee_code TEXT, machine_id TEXT, partner_code TEXT, partner_name TEXT, gstin TEXT,
 store_id TEXT, item_category TEXT, reference TEXT,
 CHECK((debit_paise=0)<>(credit_paise=0)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_journal_lines_journal_id_line_no_key ON fin_journal_lines(journal_id,line_no);
CREATE INDEX IF NOT EXISTS fin_journal_lines_account_id_idx ON fin_journal_lines(account_id,project_id);
CREATE INDEX IF NOT EXISTS fin_journal_lines_project ON fin_journal_lines(project_id,wbs_code);
CREATE INDEX IF NOT EXISTS fin_journal_lines_partner ON fin_journal_lines(company_id,partner_code) WHERE partner_code IS NOT NULL;
-- A posted journal is never changed. A correction is a reversal, which is a journal of its own.
CREATE TRIGGER IF NOT EXISTS fin_journals_no_update BEFORE UPDATE ON fin_journals BEGIN SELECT RAISE(ABORT,'A posted journal is never changed'); END;
CREATE TRIGGER IF NOT EXISTS fin_journals_no_delete BEFORE DELETE ON fin_journals BEGIN SELECT RAISE(ABORT,'A posted journal is never changed'); END;
CREATE TRIGGER IF NOT EXISTS fin_journal_lines_no_update BEFORE UPDATE ON fin_journal_lines BEGIN SELECT RAISE(ABORT,'A posted journal is never changed'); END;
CREATE TRIGGER IF NOT EXISTS fin_journal_lines_no_delete BEFORE DELETE ON fin_journal_lines BEGIN SELECT RAISE(ABORT,'A posted journal is never changed'); END;
-- A journal takes the lines it was made with and none after them. The last one must close it to the paisa.
CREATE TRIGGER IF NOT EXISTS fin_journal_lines_complete BEFORE INSERT ON fin_journal_lines
WHEN NEW.line_no>(SELECT j.line_count FROM fin_journals j WHERE j.id=NEW.journal_id)
BEGIN SELECT RAISE(ABORT,'A posted journal is never changed'); END;
CREATE TRIGGER IF NOT EXISTS fin_journal_lines_balance AFTER INSERT ON fin_journal_lines
WHEN NEW.line_no=(SELECT j.line_count FROM fin_journals j WHERE j.id=NEW.journal_id) AND EXISTS(
 SELECT 1 FROM fin_journals j WHERE j.id=NEW.journal_id AND (
  j.line_count<>(SELECT count(*) FROM fin_journal_lines l WHERE l.journal_id=j.id)
  OR j.debit_paise<>(SELECT sum(l.debit_paise) FROM fin_journal_lines l WHERE l.journal_id=j.id)
  OR j.credit_paise<>(SELECT sum(l.credit_paise) FROM fin_journal_lines l WHERE l.journal_id=j.id)))
BEGIN SELECT RAISE(ABORT,'Debit and credit of a journal are equal'); END;
-- The result of each event of the queue, one row for one event: its journal, a memo, or the reason why it failed.
CREATE TABLE IF NOT EXISTS fin_posting_log (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 queue_id TEXT NOT NULL REFERENCES core_posting_queue(id),
 event_name TEXT NOT NULL, module TEXT NOT NULL,
 result TEXT NOT NULL CHECK(result IN ('POSTED','MEMO','FAILED')),
 journal_id TEXT REFERENCES fin_journals(id),
 rule_revision INTEGER,
 reason TEXT, facts TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(facts)), fixed_by TEXT,
 tries INTEGER NOT NULL DEFAULT 1 CHECK(tries>0),
 CHECK((result='POSTED')=(journal_id IS NOT NULL)),
 CHECK((result='FAILED')=(reason IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_posting_log_queue_id_key ON fin_posting_log(queue_id);
CREATE INDEX IF NOT EXISTS fin_posting_log_event ON fin_posting_log(company_id,event_name,result);
CREATE INDEX IF NOT EXISTS fin_posting_log_project ON fin_posting_log(project_id);
CREATE INDEX IF NOT EXISTS fin_posting_log_journal ON fin_posting_log(journal_id);
-- A replay that the Accounts Manager and the CFO approved. Its request is a finance change request.
CREATE TABLE IF NOT EXISTS fin_replays (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL, event_name TEXT NOT NULL, from_on TEXT NOT NULL, to_on TEXT NOT NULL,
 journals INTEGER NOT NULL CHECK(journals>0), amount_paise INTEGER NOT NULL, print TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_replays_code_key ON fin_replays(company_id,code) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS core_posting_queue_state ON core_posting_queue(company_id,state,posting_date);
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/finance/postings','Accounts',11,'Postings','fin.posting.view','folder','ff.fin.p2318',1,20,'2027-01-01','2027-01-01','migration','migration') ON CONFLICT DO NOTHING;
