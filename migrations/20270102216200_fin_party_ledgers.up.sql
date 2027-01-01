-- Party ledgers (Step 23, ERP-162): the nightly check of the control accounts and the letters that ask a party to
-- confirm its balance. The ledgers themselves are read from fin_journal_lines and are stored nowhere.
CREATE TABLE IF NOT EXISTS fin_subledger_checks (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 checked_on TEXT NOT NULL, ledger TEXT NOT NULL, account_code TEXT NOT NULL,
 ledger_paise INTEGER NOT NULL, parties_paise INTEGER NOT NULL, difference_paise INTEGER NOT NULL,
 stray_lines INTEGER NOT NULL DEFAULT 0 CHECK(stray_lines>=0),
 CHECK(difference_paise=ledger_paise-parties_paise)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_subledger_checks_day_key ON fin_subledger_checks(company_id,checked_on,ledger,account_code);
-- Amounts: above zero is a debit, the party owes us. Our figures and items stay as they were when the letter was made.
CREATE TABLE IF NOT EXISTS fin_balance_confirmations (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 ledger TEXT NOT NULL CHECK(ledger IN ('clients','suppliers','subcontractors')),
 party_code TEXT NOT NULL, party_name TEXT NOT NULL,
 as_of TEXT NOT NULL,
 source TEXT NOT NULL CHECK(source IN ('HAND','RUN')),
 balance_paise INTEGER NOT NULL,
 holds TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(holds)),
 items TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(items)),
 state TEXT NOT NULL DEFAULT 'MADE' CHECK(state IN ('MADE','SENT','AGREED','DIFFERS','NO_REPLY')),
 sent_on TEXT, sent_how TEXT CHECK(sent_how IN ('HAND','POST','EMAIL')), sent_by TEXT,
 replied_on TEXT, replied_by TEXT, their_paise INTEGER, words TEXT,
 differences TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(differences)),
 recorded_by TEXT,
 CHECK(state='MADE' OR sent_on IS NOT NULL),
 CHECK((state IN ('AGREED','DIFFERS'))=(their_paise IS NOT NULL)),
 CHECK(state<>'DIFFERS' OR their_paise<>balance_paise)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_balance_confirmations_reference_key ON fin_balance_confirmations(company_id,reference);
CREATE UNIQUE INDEX IF NOT EXISTS fin_balance_confirmations_party_key ON fin_balance_confirmations(company_id,ledger,party_code,as_of) WHERE deleted_at IS NULL;
CREATE TRIGGER IF NOT EXISTS fin_balance_confirmations_keep BEFORE UPDATE OF balance_paise,holds,items,as_of,party_code,ledger ON fin_balance_confirmations
WHEN NEW.balance_paise<>OLD.balance_paise OR NEW.holds<>OLD.holds OR NEW.items<>OLD.items OR NEW.as_of<>OLD.as_of OR NEW.party_code<>OLD.party_code OR NEW.ledger<>OLD.ledger
BEGIN SELECT RAISE(ABORT,'The figures of a letter are never changed'); END;
CREATE INDEX IF NOT EXISTS fin_journal_lines_employee ON fin_journal_lines(company_id,employee_code) WHERE employee_code IS NOT NULL;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/finance/parties','Accounts',11,'Party ledgers','fin.party.view','folder','ff.fin.p2321',1,40,'2027-01-02','2027-01-02','migration','migration'),
('/finance/parties/party','Accounts',11,'Party','fin.party.view','folder','ff.fin.p2321',0,40,'2027-01-02','2027-01-02','migration','migration'),
('/finance/balance-confirmations','Accounts',11,'Balance confirmations','fin.party.view','folder','ff.fin.p2321',1,41,'2027-01-02','2027-01-02','migration','migration') ON CONFLICT DO NOTHING;
