-- Guarantees, earnest money and margin money on both sides (Step 23, ERP-171). A guarantee stands once: the ones of a
-- client contract in proj_guarantees, of a subcontractor in ctr_sub_guarantees, the earnest money of a tender in
-- tdr_emd. Here each gets its number and what Accounts keeps of it; only a guarantee without such a home (source OWN)
-- has its facts here.
CREATE TABLE IF NOT EXISTS fin_guarantees (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 number TEXT NOT NULL, direction TEXT NOT NULL CHECK(direction IN ('GIVEN','RECEIVED')),
 source_type TEXT NOT NULL CHECK(source_type IN ('PROJ','SUB','TENDER','OWN')), source_id TEXT,
 place TEXT NOT NULL DEFAULT 'PROJECT' CHECK(place IN ('PROJECT','HO')),
 kind TEXT CHECK(kind IN ('PERFORMANCE','ADVANCE','SECURITY','RETENTION','EMD','LC')),
 form TEXT CHECK(form IN ('GUARANTEE','LC','DEMAND_DRAFT','FIXED_DEPOSIT','ONLINE')),
 party_code TEXT, party_name TEXT, about TEXT, bank TEXT, branch TEXT, instrument_no TEXT,
 amount_paise INTEGER CHECK(amount_paise>0), cover_paise INTEGER CHECK(cover_paise>0),
 issued_on TEXT, valid_to TEXT, claim_until TEXT, needed_until TEXT,
 over_on TEXT, over_reason TEXT, end_word TEXT CHECK(end_word IN ('RETURNED','FORFEITED','TO_SECURITY')), ended_on TEXT,
 file_id TEXT REFERENCES core_files(id),
 claim_on TEXT, claim_paise INTEGER CHECK(claim_paise>0), claim_note TEXT, claim_file_id TEXT REFERENCES core_files(id),
 claim_ended_on TEXT, claim_end_note TEXT,
 CHECK((source_type='OWN')=(source_id IS NULL)),
 CHECK(source_type<>'OWN' OR (kind IS NOT NULL AND form IS NOT NULL AND party_name IS NOT NULL AND amount_paise IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_guarantees_number_key ON fin_guarantees(company_id,number);
CREATE UNIQUE INDEX IF NOT EXISTS fin_guarantees_source_key ON fin_guarantees(source_type,source_id) WHERE source_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_guarantees_project ON fin_guarantees(project_id);
CREATE INDEX IF NOT EXISTS fin_guarantees_scope ON fin_guarantees(company_id,project_id,source_type);
CREATE INDEX IF NOT EXISTS fin_guarantees_file_id_idx ON fin_guarantees(file_id);
CREATE INDEX IF NOT EXISTS fin_guarantees_claim_file_id_idx ON fin_guarantees(claim_file_id);
-- The money beside a guarantee. Each is approved and makes one journal.
CREATE TABLE IF NOT EXISTS fin_guarantee_money (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL, guarantee_id TEXT NOT NULL REFERENCES fin_guarantees(id),
 kind TEXT NOT NULL CHECK(kind IN ('MARGIN','MARGIN_BACK','COMMISSION','EMD_PAID','EMD_BACK','EMD_FORFEITED','EMD_TO_SECURITY')),
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0), on_day TEXT NOT NULL,
 bank_account_id TEXT REFERENCES fin_bank_accounts(id), bank_ref TEXT, file_id TEXT REFERENCES core_files(id),
 rate_bp INTEGER CHECK(rate_bp>0), first_day TEXT, last_day TEXT, note TEXT,
 -- The charge that Client billing entered for the same guarantee (ERP-140). It is taken into the books once.
 charge_id TEXT REFERENCES bill_guarantee_charges(id),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','IN_APPROVAL','APPROVED','WITHDRAWN')), sent_back TEXT,
 CHECK((kind='COMMISSION')=(first_day IS NOT NULL)), CHECK((first_day IS NULL)=(last_day IS NULL)), CHECK(last_day IS NULL OR last_day>=first_day),
 CHECK((kind IN ('EMD_FORFEITED','EMD_TO_SECURITY'))=(bank_account_id IS NULL)), CHECK((bank_ref IS NULL)=(bank_account_id IS NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_guarantee_money_reference_key ON fin_guarantee_money(company_id,reference);
CREATE UNIQUE INDEX IF NOT EXISTS fin_guarantee_money_bank_key ON fin_guarantee_money(company_id,bank_account_id,bank_ref,kind) WHERE bank_ref IS NOT NULL AND state<>'WITHDRAWN' AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS fin_guarantee_money_charge_key ON fin_guarantee_money(charge_id) WHERE charge_id IS NOT NULL AND state<>'WITHDRAWN' AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_guarantee_money_guarantee_id_idx ON fin_guarantee_money(guarantee_id);
CREATE INDEX IF NOT EXISTS fin_guarantee_money_bank_account_id_idx ON fin_guarantee_money(bank_account_id);
CREATE INDEX IF NOT EXISTS fin_guarantee_money_file_id_idx ON fin_guarantee_money(file_id);
CREATE INDEX IF NOT EXISTS fin_guarantee_money_project ON fin_guarantee_money(project_id);
-- The letters of Accounts about a guarantee that is not of a client contract (those are in bill_security_requests).
CREATE TABLE IF NOT EXISTS fin_guarantee_letters (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL, guarantee_id TEXT NOT NULL REFERENCES fin_guarantees(id),
 kind TEXT NOT NULL CHECK(kind IN ('EXTEND','RETURN','HANDBACK')), until_on TEXT,
 letter_json TEXT NOT NULL CHECK(json_valid(letter_json)),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','IN_APPROVAL','APPROVED','SENT','CLOSED','WITHDRAWN')), sent_back TEXT,
 sent_on TEXT, sent_ref TEXT, answered_on TEXT, answer_ref TEXT, answer_file_id TEXT REFERENCES core_files(id),
 CHECK((kind='EXTEND')=(until_on IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_guarantee_letters_reference_key ON fin_guarantee_letters(company_id,reference);
CREATE UNIQUE INDEX IF NOT EXISTS fin_guarantee_letters_open_key ON fin_guarantee_letters(guarantee_id) WHERE state NOT IN ('CLOSED','WITHDRAWN') AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_guarantee_letters_guarantee_id_idx ON fin_guarantee_letters(guarantee_id);
CREATE INDEX IF NOT EXISTS fin_guarantee_letters_answer_file_id_idx ON fin_guarantee_letters(answer_file_id);
CREATE INDEX IF NOT EXISTS fin_guarantee_letters_project ON fin_guarantee_letters(project_id);
-- The non-fund limit that a bank sanctioned, by its day. names: how the bank is written on the guarantees.
CREATE TABLE IF NOT EXISTS fin_guarantee_limits (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 bank TEXT NOT NULL, names TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(names)),
 limit_paise INTEGER NOT NULL CHECK(limit_paise>=0), valid_from TEXT NOT NULL, sanction_ref TEXT NOT NULL,
 file_id TEXT REFERENCES core_files(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_guarantee_limits_day_key ON fin_guarantee_limits(company_id,bank,valid_from) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_guarantee_limits_file_id_idx ON fin_guarantee_limits(file_id);
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('FIN_GUARANTEE_MONEY:1','FIN_GUARANTEE_MONEY',1,'[{"code": "ACCMGR", "role": "ACCMGR", "label": "Accounts Manager", "when": {"field": "makerRole", "except": "ACCMGR"}, "reason": "The Accounts Manager made the paper"}, {"code": "CFO", "role": "CFO", "label": "CFO"}]',1,'2027-01-06','migration','2027-01-06','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/finance/guarantees','Accounts',11,'Guarantees and EMD','fin.guarantee.view','folder','ff.fin.p2330',1,17,'2027-01-06','2027-01-06','migration','migration') ON CONFLICT DO NOTHING;
