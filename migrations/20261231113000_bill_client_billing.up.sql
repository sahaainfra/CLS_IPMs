-- Client billing (Step 22, ERP-130). bill_client_bills, bill_client_lines, bill_deductions,
-- bill_advances and fin_receipts of Step 11 stay what they are: the ledger of what the
-- client has certified, deducted and paid. The tables here are the papers that lead to it.
INSERT INTO iam_roles(id,designation,scope,created_at,created_by,updated_at,updated_by) VALUES
('BILLMGR','Billing and Commercial Manager','standard','2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
-- One value for the company, one for a project, one for a client contract.
CREATE TABLE IF NOT EXISTS bill_options (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 key TEXT NOT NULL,
 contract_id TEXT REFERENCES proj_contracts(id),
 value TEXT NOT NULL,
 reason TEXT NOT NULL,
 CHECK(contract_id IS NULL OR project_id IS NOT NULL),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- What a client contract says about billing and Step 11 has no field for (ERP-132 fills it).
CREATE TABLE IF NOT EXISTS bill_contract_terms (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 contract_id TEXT NOT NULL REFERENCES proj_contracts(id),
 revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','WITHDRAWN','APPROVED','SUPERSEDED')),
 cut_off_day INTEGER CHECK(cut_off_day BETWEEN 1 AND 31),
 certifying_chain_json TEXT NOT NULL DEFAULT '[]',
 certification_days INTEGER CHECK(certification_days>0),
 stage_part_claim INTEGER CHECK(stage_part_claim IN (0,1)),
 labour_documents INTEGER CHECK(labour_documents IN (0,1)),
 registers_rule TEXT CHECK(registers_rule IN ('NONE','EVERY','ALTERNATE')),
 check_share_json TEXT,
 extra_on_account_bp INTEGER CHECK(extra_on_account_bp BETWEEN 0 AND 10000),
 sac_code TEXT,
 late_interest_bp INTEGER CHECK(late_interest_bp>=0),
 more_json TEXT NOT NULL DEFAULT '{}',
 source_note TEXT,
 UNIQUE(company_id,contract_id,revision),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The billing clauses of the contract and the control that answers each of them (ERP-132).
CREATE TABLE IF NOT EXISTS bill_term_clauses (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 contract_id TEXT NOT NULL REFERENCES proj_contracts(id),
 terms_id TEXT REFERENCES bill_contract_terms(id),
 position INTEGER NOT NULL CHECK(position>0),
 clause_no TEXT NOT NULL,
 title TEXT,
 rule TEXT NOT NULL,
 control TEXT NOT NULL CHECK(control IN ('GATE','DEDUCTION','ALERT','REPORT','RECORD','MANUAL','NONE')),
 control_note TEXT,
 evidence TEXT,
 state TEXT NOT NULL CHECK(state IN ('BUILT_IN','MANUAL_CHECK','NOT_IN_CONTRACT')),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The client's own papers for a bill (ERP-145).
CREATE TABLE IF NOT EXISTS bill_client_formats (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 contract_id TEXT NOT NULL REFERENCES proj_contracts(id),
 code TEXT NOT NULL,
 name TEXT NOT NULL,
 kind TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','APPROVED','SUPERSEDED')),
 layout_json TEXT NOT NULL DEFAULT '{}',
 template_file_id TEXT REFERENCES core_files(id),
 UNIQUE(company_id,contract_id,code,revision),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- What the client asks for, in writing.
CREATE TABLE IF NOT EXISTS bill_client_instructions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 contract_id TEXT NOT NULL REFERENCES proj_contracts(id),
 reference TEXT NOT NULL,
 given_on TEXT NOT NULL,
 given_by TEXT NOT NULL,
 firm TEXT,
 channel TEXT NOT NULL CHECK(channel IN ('LETTER','SITE_ORDER_BOOK','MINUTES','MAIL','DRAWING')),
 document_ref TEXT,
 document_file_id TEXT NOT NULL REFERENCES core_files(id),
 description TEXT NOT NULL,
 leads_to TEXT CHECK(leads_to IN ('WITHIN_BOQ','EXTRA','SUBSTITUTED','DEVIATION','CHANGE_OF_SCOPE','NO_COST')),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','WITHDRAWN','APPROVED')),
 source TEXT NOT NULL DEFAULT 'ERP' CHECK(source IN ('ERP','EARLIER')),
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- Extra and substituted items, with the client's decision (ERP-137).
CREATE TABLE IF NOT EXISTS bill_extra_items (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 contract_id TEXT NOT NULL REFERENCES proj_contracts(id),
 reference TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('EXTRA','SUBSTITUTED','CHANGE_OF_SCOPE')),
 instruction_id TEXT REFERENCES bill_client_instructions(id),
 description TEXT NOT NULL,
 unit TEXT,
 quantity_milli INTEGER CHECK(quantity_milli>0),
 rate_paise INTEGER CHECK(rate_paise>0),
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
 rate_basis TEXT,
 wbs_code TEXT,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','WITHDRAWN','WITH_CLIENT','APPROVED','REJECTED')),
 sent_on TEXT,
 decided_on TEXT,
 approved_rate_paise INTEGER CHECK(approved_rate_paise>0),
 approval_file_id TEXT REFERENCES core_files(id),
 source TEXT NOT NULL DEFAULT 'ERP' CHECK(source IN ('ERP','EARLIER')),
 UNIQUE(company_id,contract_id,reference),
 CHECK(state<>'APPROVED' OR approval_file_id IS NOT NULL),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The bill to the client on its way: prepared, approved, sent, certified, paid. What the client has certified stays in bill_client_bills of Step 11, one row for each bill (ledger_bill_id), so no total is kept twice.
CREATE TABLE IF NOT EXISTS bill_bills (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 contract_id TEXT NOT NULL REFERENCES proj_contracts(id),
 billing_part_id TEXT REFERENCES proj_payment_parts(id),
 reference TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
 supersedes_id TEXT REFERENCES bill_bills(id),
 bill_kind_detail TEXT NOT NULL CHECK(bill_kind_detail IN ('RA','STAGE','MILESTONE','MIXED','ESCALATION','FINAL')),
 source TEXT NOT NULL DEFAULT 'ERP' CHECK(source IN ('ERP','EARLIER')),
 period_from TEXT NOT NULL,
 period_to TEXT NOT NULL CHECK(period_to>=period_from),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','IN_APPROVAL','APPROVED','SUBMITTED','CERTIFIED','SUPERSEDED','WITHDRAWN')),
 sent_back TEXT,
 client_state TEXT NOT NULL DEFAULT 'NOT_SENT' CHECK(client_state IN ('NOT_SENT','SUBMITTED','CHECKED','RECOMMENDED','CERTIFIED','PAID')),
 gross_paise INTEGER NOT NULL DEFAULT 0 CHECK(gross_paise>=0),
 held_paise INTEGER NOT NULL DEFAULT 0 CHECK(held_paise>=0),
 deductions_json TEXT NOT NULL DEFAULT '[]',
 net_paise INTEGER,
 certified_paise INTEGER CHECK(certified_paise>=0),
 certified_net_paise INTEGER CHECK(certified_net_paise>=0),
 client_format_id TEXT REFERENCES bill_client_formats(id),
 checklist_json TEXT NOT NULL DEFAULT '[]',
 hold_reasons_json TEXT NOT NULL DEFAULT '[]',
 approved_at TEXT,
 submitted_at TEXT,
 submitted_on TEXT,
 submitted_by TEXT REFERENCES iam_users(id),
 submission_ref TEXT,
 client_check_at TEXT,
 recommended_on TEXT,
 certified_on TEXT,
 paid_on TEXT,
 certification_due_on TEXT,
 payment_due_on TEXT,
 alternate_registers_due INTEGER NOT NULL DEFAULT 0 CHECK(alternate_registers_due IN (0,1)),
 override_id TEXT REFERENCES bill_gate_log(id),
 ledger_bill_id TEXT REFERENCES bill_client_bills(id),
 note TEXT,
 UNIQUE(company_id,project_id,reference,revision),
 CHECK(state<>'SUBMITTED' OR submitted_on IS NOT NULL),
 CHECK(state<>'CERTIFIED' OR certified_paise IS NOT NULL),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The lines of a bill with previous, this and cumulative figures. A held line stands beside the bill and is not in its amount.
CREATE TABLE IF NOT EXISTS bill_client_bill_items (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 bill_id TEXT NOT NULL REFERENCES bill_bills(id),
 part_id TEXT REFERENCES proj_payment_parts(id),
 position INTEGER NOT NULL CHECK(position>0),
 item_kind TEXT NOT NULL CHECK(item_kind IN ('BOQ','EXTRA','STAGE','MILESTONE','AREA','ESCALATION')),
 stage_id TEXT REFERENCES proj_payment_stages(id),
 milestone_id TEXT REFERENCES proj_records(id),
 boq_line_id TEXT REFERENCES proj_boq_lines(id),
 extra_item_id TEXT REFERENCES bill_extra_items(id),
 item_code TEXT,
 description TEXT NOT NULL,
 unit TEXT,
 rate_paise INTEGER,
 previous_milli INTEGER NOT NULL DEFAULT 0,
 this_milli INTEGER NOT NULL DEFAULT 0,
 cumulative_milli INTEGER NOT NULL DEFAULT 0,
 previous_bp INTEGER NOT NULL DEFAULT 0,
 stage_pct_claimed_bp INTEGER CHECK(stage_pct_claimed_bp BETWEEN 1 AND 10000),
 previous_paise INTEGER NOT NULL DEFAULT 0,
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
 cumulative_paise INTEGER NOT NULL,
 certified_milli INTEGER,
 certified_bp INTEGER,
 certified_paise INTEGER CHECK(certified_paise>=0),
 wbs_code TEXT,
 drawing_refs_json TEXT NOT NULL DEFAULT '[]',
 photo_ids_json TEXT NOT NULL DEFAULT '[]',
 held INTEGER NOT NULL DEFAULT 0 CHECK(held IN (0,1)),
 held_reason TEXT,
 held_source_type TEXT CHECK(held_source_type IN ('NCR','RFI','PERMIT','EXTRA_NOT_APPROVED','CLIENT_DEFERRED','PROOF_MISSING')),
 held_source_id TEXT,
 held_source_no TEXT,
 CHECK(held=0 OR (held_reason IS NOT NULL AND held_source_type IS NOT NULL)),
 CHECK(cumulative_milli=previous_milli+this_milli AND cumulative_paise=previous_paise+amount_paise),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The measurement book of the client: each line is measured, checked and approved before it can be billed.
CREATE TABLE IF NOT EXISTS bill_mb_entries (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 contract_id TEXT NOT NULL REFERENCES proj_contracts(id),
 part_id TEXT REFERENCES proj_payment_parts(id),
 reference TEXT NOT NULL,
 source TEXT NOT NULL DEFAULT 'ERP' CHECK(source IN ('ERP','EARLIER')),
 book TEXT,
 page_no INTEGER,
 line_no INTEGER,
 boq_line_id TEXT REFERENCES proj_boq_lines(id),
 stage_id TEXT REFERENCES proj_payment_stages(id),
 extra_item_id TEXT REFERENCES bill_extra_items(id),
 item_code TEXT,
 description TEXT NOT NULL,
 unit TEXT NOT NULL,
 rate_paise INTEGER CHECK(rate_paise>0),
 wbs_code TEXT,
 place TEXT,
 measured_on TEXT NOT NULL,
 template TEXT NOT NULL CHECK(template IN ('QTY','DIM')),
 number_milli INTEGER,
 length_milli INTEGER,
 breadth_milli INTEGER,
 depth_milli INTEGER,
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 activity_id TEXT,
 dpr_work_id TEXT,
 wa_id TEXT,
 ir_id TEXT,
 drawing_id TEXT REFERENCES engg_drawings(id),
 drawing_ref TEXT,
 source_type TEXT,
 source_ids_json TEXT NOT NULL DEFAULT '[]',
 photo_ids_json TEXT NOT NULL DEFAULT '[]',
 captured_at TEXT,
 checked_on TEXT,
 checked_by_name TEXT,
 checked_by_firm TEXT,
 check_level TEXT,
 checked_milli INTEGER CHECK(checked_milli>=0),
 check_note TEXT,
 check_file_id TEXT REFERENCES core_files(id),
 eligibility_json TEXT NOT NULL DEFAULT '[]',
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','APPROVED','WITHDRAWN')),
 sent_back TEXT,
 item_id TEXT REFERENCES bill_client_bill_items(id),
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- What the client checked, recommended or certified, only from the client's own paper, which is attached.
CREATE TABLE IF NOT EXISTS bill_certifications (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 bill_id TEXT NOT NULL REFERENCES bill_bills(id),
 reference TEXT NOT NULL,
 stage TEXT NOT NULL CHECK(stage IN ('CHECKED','RECOMMENDED','CERTIFIED')),
 checked_by_name TEXT,
 checked_on TEXT,
 recommended_by_name TEXT,
 recommended_on TEXT,
 certified_by_name TEXT,
 certified_on TEXT,
 client_doc_ref TEXT,
 client_doc_file_id TEXT NOT NULL REFERENCES core_files(id),
 submitted_paise INTEGER NOT NULL,
 certified_paise INTEGER CHECK(certified_paise>=0),
 deductions_json TEXT NOT NULL DEFAULT '[]',
 worked_net_paise INTEGER,
 net_paise INTEGER,
 differences_json TEXT NOT NULL DEFAULT '[]',
 penalties_json TEXT NOT NULL DEFAULT '[]',
 disputed_paise INTEGER NOT NULL DEFAULT 0 CHECK(disputed_paise>=0),
 state TEXT NOT NULL DEFAULT 'RECORDED' CHECK(state IN ('RECORDED','SUBMITTED','RETURNED','WITHDRAWN','ACCEPTED','DISPUTED')),
 source TEXT NOT NULL DEFAULT 'ERP' CHECK(source IN ('ERP','EARLIER')),
 note TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- Money of the client on the bank statement, recorded by Accounts against a bank reference.
CREATE TABLE IF NOT EXISTS bill_receipts (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 contract_id TEXT NOT NULL REFERENCES proj_contracts(id),
 reference TEXT NOT NULL,
 received_on TEXT NOT NULL,
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
 bank_ref TEXT NOT NULL,
 advice_file_id TEXT REFERENCES core_files(id),
 advice_deductions_json TEXT NOT NULL DEFAULT '[]',
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','WITHDRAWN','APPROVED')),
 source TEXT NOT NULL DEFAULT 'ERP' CHECK(source IN ('ERP','EARLIER')),
 note TEXT,
 UNIQUE(company_id,reference),
 UNIQUE(company_id,bank_ref),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- Which bill the money is for. The short amount is the certified net less what came and less what the advice names.
CREATE TABLE IF NOT EXISTS bill_receipt_allocations (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 receipt_id TEXT NOT NULL REFERENCES bill_receipts(id),
 bill_id TEXT NOT NULL REFERENCES bill_bills(id),
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
 advice_paise INTEGER NOT NULL DEFAULT 0 CHECK(advice_paise>=0),
 short_paise INTEGER NOT NULL DEFAULT 0 CHECK(short_paise>=0),
 fin_receipt_id TEXT REFERENCES fin_receipts(id),
 UNIQUE(receipt_id,bill_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- Each step of the client on a bill, with the day it is expected and the day it came.
CREATE TABLE IF NOT EXISTS bill_followups (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 bill_id TEXT NOT NULL REFERENCES bill_bills(id),
 step TEXT NOT NULL CHECK(step IN ('SUBMITTED','CHECKED','RECOMMENDED','CERTIFIED','PAID')),
 with_whom TEXT,
 expected_on TEXT,
 done_on TEXT,
 owner_id TEXT REFERENCES iam_users(id),
 note TEXT,
 UNIQUE(bill_id,step),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- Milestone money that the client keeps back, and its refund.
CREATE TABLE IF NOT EXISTS bill_withheld (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 contract_id TEXT NOT NULL REFERENCES proj_contracts(id),
 reference TEXT NOT NULL,
 milestone_id TEXT NOT NULL REFERENCES proj_records(id),
 bill_id TEXT NOT NULL REFERENCES bill_bills(id),
 due_on TEXT NOT NULL,
 achieved_on TEXT,
 days_late INTEGER CHECK(days_late>=0),
 withheld_bp INTEGER,
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
 refund_rule TEXT,
 refund_bill_id TEXT REFERENCES bill_bills(id),
 refunded_on TEXT,
 money_id TEXT REFERENCES proj_milestone_money(id),
 state TEXT NOT NULL DEFAULT 'WITHHELD' CHECK(state IN ('WITHHELD','REFUND_ASKED','REFUNDED','LOST')),
 UNIQUE(company_id,reference),
 UNIQUE(company_id,milestone_id,bill_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- Penalties and recoveries that the client names, expected or made, and what we decide.
CREATE TABLE IF NOT EXISTS bill_client_deductions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 contract_id TEXT NOT NULL REFERENCES proj_contracts(id),
 reference TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('SAFETY_PENALTY','QUALITY','COMPENSATION_FOR_DELAY','REJECTED_WORK','WATER_POWER','TESTING','OTHER')),
 description TEXT NOT NULL,
 source_no TEXT,
 notice_on TEXT NOT NULL,
 clause TEXT,
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
 document_file_id TEXT NOT NULL REFERENCES core_files(id),
 expected_bill_id TEXT REFERENCES bill_bills(id),
 certification_id TEXT REFERENCES bill_certifications(id),
 state TEXT NOT NULL DEFAULT 'EXPECTED' CHECK(state IN ('EXPECTED','DEDUCTED','NOT_DEDUCTED','DISPUTED','CLOSED')),
 decision TEXT CHECK(decision IN ('PASS_ON','PASS_ON_PART','OUR_COST','DISPUTE','ASK_EXTENSION')),
 decision_reason TEXT,
 passed_paise INTEGER CHECK(passed_paise>=0),
 debit_note_id TEXT,
 decided_by TEXT REFERENCES iam_users(id),
 decided_at TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- An item that goes past its contract quantity, and what the client answers.
CREATE TABLE IF NOT EXISTS bill_deviation_statements (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 contract_id TEXT NOT NULL REFERENCES proj_contracts(id),
 reference TEXT NOT NULL,
 boq_line_id TEXT REFERENCES proj_boq_lines(id),
 item_code TEXT NOT NULL,
 description TEXT NOT NULL,
 unit TEXT NOT NULL,
 contract_milli INTEGER NOT NULL CHECK(contract_milli>0),
 executed_milli INTEGER NOT NULL CHECK(executed_milli>=0),
 forecast_milli INTEGER NOT NULL CHECK(forecast_milli>=0),
 deviation_bp INTEGER NOT NULL,
 limit_bp INTEGER,
 reason TEXT,
 statement_on TEXT NOT NULL,
 sent_on TEXT,
 answer TEXT CHECK(answer IN ('ACCEPTED','PART','REFUSED')),
 answered_on TEXT,
 answer_file_id TEXT REFERENCES core_files(id),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','WITHDRAWN','WITH_CLIENT','CLOSED')),
 source TEXT NOT NULL DEFAULT 'ERP' CHECK(source IN ('ERP','EARLIER')),
 UNIQUE(company_id,contract_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- Theoretical against actual use of a material, before a bill.
CREATE TABLE IF NOT EXISTS bill_consumption_checks (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 contract_id TEXT NOT NULL REFERENCES proj_contracts(id),
 bill_id TEXT REFERENCES bill_bills(id),
 reference TEXT NOT NULL,
 material TEXT NOT NULL,
 unit TEXT NOT NULL,
 checked_on TEXT NOT NULL,
 theoretical_milli INTEGER NOT NULL CHECK(theoretical_milli>0),
 actual_milli INTEGER NOT NULL CHECK(actual_milli>=0),
 plus_bp INTEGER NOT NULL CHECK(plus_bp>=0),
 minus_bp INTEGER CHECK(minus_bp>=0),
 difference_bp INTEGER NOT NULL,
 beyond_milli INTEGER NOT NULL DEFAULT 0,
 word TEXT NOT NULL CHECK(word IN ('WITHIN','ABOVE','BELOW')),
 source TEXT NOT NULL DEFAULT 'ERP' CHECK(source IN ('ERP','EARLIER')),
 UNIQUE(company_id,contract_id,reference,material),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- Every line that a gate held, and every release, with the person and the reason.
CREATE TABLE IF NOT EXISTS bill_gate_log (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 bill_id TEXT NOT NULL REFERENCES bill_bills(id),
 item_id TEXT REFERENCES bill_client_bill_items(id),
 gate TEXT NOT NULL CHECK(gate IN ('NCR','RFI','PERMIT','EXTRA_NOT_APPROVED','CLIENT_DEFERRED','PROOF_MISSING','MIN_INTERIM_BILL','LABOUR_DOCUMENTS','REGISTERS','CHECKLIST')),
 action TEXT NOT NULL CHECK(action IN ('HELD','ASKED','OVERRIDDEN','CLEARED','REFUSED')),
 state TEXT NOT NULL CHECK(state IN ('OPEN','SUBMITTED','RETURNED','WITHDRAWN','CLOSED')),
 source_id TEXT,
 source_no TEXT,
 amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 reason TEXT NOT NULL,
 closed_at TEXT,
 closed_by TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- A line of the bill checklist switched off, or an own line, for one contract (ERP-134).
CREATE TABLE IF NOT EXISTS bill_checklist_changes (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 contract_id TEXT NOT NULL REFERENCES proj_contracts(id),
 reference TEXT NOT NULL,
 line_key TEXT NOT NULL,
 label TEXT,
 action TEXT NOT NULL CHECK(action IN ('OFF','ON','ADD','REMOVE')),
 reason TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','WITHDRAWN','APPROVED')),
 in_force_from TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bill_options_scope_idx ON bill_options(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_options_project_id_idx ON bill_options(project_id);
CREATE INDEX IF NOT EXISTS bill_options_contract_id_idx ON bill_options(contract_id);
CREATE INDEX IF NOT EXISTS bill_contract_terms_scope_idx ON bill_contract_terms(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_contract_terms_project_id_idx ON bill_contract_terms(project_id);
CREATE INDEX IF NOT EXISTS bill_contract_terms_contract_id_idx ON bill_contract_terms(contract_id);
CREATE INDEX IF NOT EXISTS bill_term_clauses_scope_idx ON bill_term_clauses(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_term_clauses_project_id_idx ON bill_term_clauses(project_id);
CREATE INDEX IF NOT EXISTS bill_term_clauses_contract_id_idx ON bill_term_clauses(contract_id);
CREATE INDEX IF NOT EXISTS bill_term_clauses_terms_id_idx ON bill_term_clauses(terms_id);
CREATE INDEX IF NOT EXISTS bill_client_formats_scope_idx ON bill_client_formats(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_client_formats_project_id_idx ON bill_client_formats(project_id);
CREATE INDEX IF NOT EXISTS bill_client_formats_contract_id_idx ON bill_client_formats(contract_id);
CREATE INDEX IF NOT EXISTS bill_client_formats_template_file_id_idx ON bill_client_formats(template_file_id);
CREATE INDEX IF NOT EXISTS bill_client_instructions_scope_idx ON bill_client_instructions(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_client_instructions_project_id_idx ON bill_client_instructions(project_id);
CREATE INDEX IF NOT EXISTS bill_client_instructions_contract_id_idx ON bill_client_instructions(contract_id);
CREATE INDEX IF NOT EXISTS bill_client_instructions_document_file_id_idx ON bill_client_instructions(document_file_id);
CREATE INDEX IF NOT EXISTS bill_extra_items_scope_idx ON bill_extra_items(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_extra_items_project_id_idx ON bill_extra_items(project_id);
CREATE INDEX IF NOT EXISTS bill_extra_items_contract_id_idx ON bill_extra_items(contract_id);
CREATE INDEX IF NOT EXISTS bill_extra_items_instruction_id_idx ON bill_extra_items(instruction_id);
CREATE INDEX IF NOT EXISTS bill_extra_items_approval_file_id_idx ON bill_extra_items(approval_file_id);
CREATE INDEX IF NOT EXISTS bill_bills_scope_idx ON bill_bills(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_bills_project_id_idx ON bill_bills(project_id);
CREATE INDEX IF NOT EXISTS bill_bills_contract_id_idx ON bill_bills(contract_id);
CREATE INDEX IF NOT EXISTS bill_bills_billing_part_id_idx ON bill_bills(billing_part_id);
CREATE INDEX IF NOT EXISTS bill_bills_supersedes_id_idx ON bill_bills(supersedes_id);
CREATE INDEX IF NOT EXISTS bill_bills_client_format_id_idx ON bill_bills(client_format_id);
CREATE INDEX IF NOT EXISTS bill_bills_submitted_by_idx ON bill_bills(submitted_by);
CREATE INDEX IF NOT EXISTS bill_bills_override_id_idx ON bill_bills(override_id);
CREATE INDEX IF NOT EXISTS bill_bills_ledger_bill_id_idx ON bill_bills(ledger_bill_id);
CREATE INDEX IF NOT EXISTS bill_client_bill_items_scope_idx ON bill_client_bill_items(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_client_bill_items_project_id_idx ON bill_client_bill_items(project_id);
CREATE INDEX IF NOT EXISTS bill_client_bill_items_bill_id_idx ON bill_client_bill_items(bill_id);
CREATE INDEX IF NOT EXISTS bill_client_bill_items_part_id_idx ON bill_client_bill_items(part_id);
CREATE INDEX IF NOT EXISTS bill_client_bill_items_stage_id_idx ON bill_client_bill_items(stage_id);
CREATE INDEX IF NOT EXISTS bill_client_bill_items_milestone_id_idx ON bill_client_bill_items(milestone_id);
CREATE INDEX IF NOT EXISTS bill_client_bill_items_boq_line_id_idx ON bill_client_bill_items(boq_line_id);
CREATE INDEX IF NOT EXISTS bill_client_bill_items_extra_item_id_idx ON bill_client_bill_items(extra_item_id);
CREATE INDEX IF NOT EXISTS bill_mb_entries_scope_idx ON bill_mb_entries(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_mb_entries_project_id_idx ON bill_mb_entries(project_id);
CREATE INDEX IF NOT EXISTS bill_mb_entries_contract_id_idx ON bill_mb_entries(contract_id);
CREATE INDEX IF NOT EXISTS bill_mb_entries_part_id_idx ON bill_mb_entries(part_id);
CREATE INDEX IF NOT EXISTS bill_mb_entries_boq_line_id_idx ON bill_mb_entries(boq_line_id);
CREATE INDEX IF NOT EXISTS bill_mb_entries_stage_id_idx ON bill_mb_entries(stage_id);
CREATE INDEX IF NOT EXISTS bill_mb_entries_extra_item_id_idx ON bill_mb_entries(extra_item_id);
CREATE INDEX IF NOT EXISTS bill_mb_entries_drawing_id_idx ON bill_mb_entries(drawing_id);
CREATE INDEX IF NOT EXISTS bill_mb_entries_check_file_id_idx ON bill_mb_entries(check_file_id);
CREATE INDEX IF NOT EXISTS bill_mb_entries_item_id_idx ON bill_mb_entries(item_id);
CREATE INDEX IF NOT EXISTS bill_certifications_scope_idx ON bill_certifications(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_certifications_project_id_idx ON bill_certifications(project_id);
CREATE INDEX IF NOT EXISTS bill_certifications_bill_id_idx ON bill_certifications(bill_id);
CREATE INDEX IF NOT EXISTS bill_certifications_client_doc_file_id_idx ON bill_certifications(client_doc_file_id);
CREATE INDEX IF NOT EXISTS bill_receipts_scope_idx ON bill_receipts(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_receipts_project_id_idx ON bill_receipts(project_id);
CREATE INDEX IF NOT EXISTS bill_receipts_contract_id_idx ON bill_receipts(contract_id);
CREATE INDEX IF NOT EXISTS bill_receipts_advice_file_id_idx ON bill_receipts(advice_file_id);
CREATE INDEX IF NOT EXISTS bill_receipt_allocations_scope_idx ON bill_receipt_allocations(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_receipt_allocations_project_id_idx ON bill_receipt_allocations(project_id);
CREATE INDEX IF NOT EXISTS bill_receipt_allocations_receipt_id_idx ON bill_receipt_allocations(receipt_id);
CREATE INDEX IF NOT EXISTS bill_receipt_allocations_bill_id_idx ON bill_receipt_allocations(bill_id);
CREATE INDEX IF NOT EXISTS bill_receipt_allocations_fin_receipt_id_idx ON bill_receipt_allocations(fin_receipt_id);
CREATE INDEX IF NOT EXISTS bill_followups_scope_idx ON bill_followups(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_followups_project_id_idx ON bill_followups(project_id);
CREATE INDEX IF NOT EXISTS bill_followups_bill_id_idx ON bill_followups(bill_id);
CREATE INDEX IF NOT EXISTS bill_followups_owner_id_idx ON bill_followups(owner_id);
CREATE INDEX IF NOT EXISTS bill_withheld_scope_idx ON bill_withheld(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_withheld_project_id_idx ON bill_withheld(project_id);
CREATE INDEX IF NOT EXISTS bill_withheld_contract_id_idx ON bill_withheld(contract_id);
CREATE INDEX IF NOT EXISTS bill_withheld_milestone_id_idx ON bill_withheld(milestone_id);
CREATE INDEX IF NOT EXISTS bill_withheld_bill_id_idx ON bill_withheld(bill_id);
CREATE INDEX IF NOT EXISTS bill_withheld_refund_bill_id_idx ON bill_withheld(refund_bill_id);
CREATE INDEX IF NOT EXISTS bill_withheld_money_id_idx ON bill_withheld(money_id);
CREATE INDEX IF NOT EXISTS bill_client_deductions_scope_idx ON bill_client_deductions(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_client_deductions_project_id_idx ON bill_client_deductions(project_id);
CREATE INDEX IF NOT EXISTS bill_client_deductions_contract_id_idx ON bill_client_deductions(contract_id);
CREATE INDEX IF NOT EXISTS bill_client_deductions_document_file_id_idx ON bill_client_deductions(document_file_id);
CREATE INDEX IF NOT EXISTS bill_client_deductions_expected_bill_id_idx ON bill_client_deductions(expected_bill_id);
CREATE INDEX IF NOT EXISTS bill_client_deductions_certification_id_idx ON bill_client_deductions(certification_id);
CREATE INDEX IF NOT EXISTS bill_client_deductions_decided_by_idx ON bill_client_deductions(decided_by);
CREATE INDEX IF NOT EXISTS bill_deviation_statements_scope_idx ON bill_deviation_statements(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_deviation_statements_project_id_idx ON bill_deviation_statements(project_id);
CREATE INDEX IF NOT EXISTS bill_deviation_statements_contract_id_idx ON bill_deviation_statements(contract_id);
CREATE INDEX IF NOT EXISTS bill_deviation_statements_boq_line_id_idx ON bill_deviation_statements(boq_line_id);
CREATE INDEX IF NOT EXISTS bill_deviation_statements_answer_file_id_idx ON bill_deviation_statements(answer_file_id);
CREATE INDEX IF NOT EXISTS bill_consumption_checks_scope_idx ON bill_consumption_checks(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_consumption_checks_project_id_idx ON bill_consumption_checks(project_id);
CREATE INDEX IF NOT EXISTS bill_consumption_checks_contract_id_idx ON bill_consumption_checks(contract_id);
CREATE INDEX IF NOT EXISTS bill_consumption_checks_bill_id_idx ON bill_consumption_checks(bill_id);
CREATE INDEX IF NOT EXISTS bill_gate_log_scope_idx ON bill_gate_log(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_gate_log_project_id_idx ON bill_gate_log(project_id);
CREATE INDEX IF NOT EXISTS bill_gate_log_bill_id_idx ON bill_gate_log(bill_id);
CREATE INDEX IF NOT EXISTS bill_gate_log_item_id_idx ON bill_gate_log(item_id);
CREATE INDEX IF NOT EXISTS bill_checklist_changes_scope_idx ON bill_checklist_changes(company_id,project_id);
CREATE INDEX IF NOT EXISTS bill_checklist_changes_project_id_idx ON bill_checklist_changes(project_id);
CREATE INDEX IF NOT EXISTS bill_checklist_changes_contract_id_idx ON bill_checklist_changes(contract_id);
CREATE UNIQUE INDEX IF NOT EXISTS bill_options_key ON bill_options(company_id,key,coalesce(project_id,''),coalesce(contract_id,'')) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS bill_client_bill_items_key ON bill_client_bill_items(bill_id,position) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS bill_bills_state_idx ON bill_bills(company_id,project_id,state,client_state);
CREATE INDEX IF NOT EXISTS bill_mb_entries_state_idx ON bill_mb_entries(company_id,project_id,state);
CREATE INDEX IF NOT EXISTS bill_gate_log_state_idx ON bill_gate_log(company_id,project_id,state);
-- The guarantees of Step 11 say what they are for: only the performance guarantee was there.
ALTER TABLE proj_guarantees ADD COLUMN kind TEXT NOT NULL DEFAULT 'PERFORMANCE';
ALTER TABLE proj_guarantees ADD COLUMN issued_on TEXT;
ALTER TABLE proj_guarantees ADD COLUMN claim_until TEXT;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.bill.p2210:default:*','ff.bill.p2210','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2210:environment:development','ff.bill.p2210','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2210:environment:test','ff.bill.p2210','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2211:default:*','ff.bill.p2211','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2211:environment:development','ff.bill.p2211','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2211:environment:test','ff.bill.p2211','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2212:default:*','ff.bill.p2212','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2212:environment:development','ff.bill.p2212','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2212:environment:test','ff.bill.p2212','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2213:default:*','ff.bill.p2213','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2213:environment:development','ff.bill.p2213','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2213:environment:test','ff.bill.p2213','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2214:default:*','ff.bill.p2214','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2214:environment:development','ff.bill.p2214','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2214:environment:test','ff.bill.p2214','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2215:default:*','ff.bill.p2215','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2215:environment:development','ff.bill.p2215','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2215:environment:test','ff.bill.p2215','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2216:default:*','ff.bill.p2216','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2216:environment:development','ff.bill.p2216','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2216:environment:test','ff.bill.p2216','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2217:default:*','ff.bill.p2217','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2217:environment:development','ff.bill.p2217','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2217:environment:test','ff.bill.p2217','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2218:default:*','ff.bill.p2218','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2218:environment:development','ff.bill.p2218','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2218:environment:test','ff.bill.p2218','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2219:default:*','ff.bill.p2219','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2219:environment:development','ff.bill.p2219','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2219:environment:test','ff.bill.p2219','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2220:default:*','ff.bill.p2220','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2220:environment:development','ff.bill.p2220','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2220:environment:test','ff.bill.p2220','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2221:default:*','ff.bill.p2221','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2221:environment:development','ff.bill.p2221','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2221:environment:test','ff.bill.p2221','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2222:default:*','ff.bill.p2222','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2222:environment:development','ff.bill.p2222','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2222:environment:test','ff.bill.p2222','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2223:default:*','ff.bill.p2223','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2223:environment:development','ff.bill.p2223','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2223:environment:test','ff.bill.p2223','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2224:default:*','ff.bill.p2224','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2224:environment:development','ff.bill.p2224','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2224:environment:test','ff.bill.p2224','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2225:default:*','ff.bill.p2225','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2225:environment:development','ff.bill.p2225','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2225:environment:test','ff.bill.p2225','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2226:default:*','ff.bill.p2226','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2226:environment:development','ff.bill.p2226','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2226:environment:test','ff.bill.p2226','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2227:default:*','ff.bill.p2227','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2227:environment:development','ff.bill.p2227','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2227:environment:test','ff.bill.p2227','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2228:default:*','ff.bill.p2228','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2228:environment:development','ff.bill.p2228','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2228:environment:test','ff.bill.p2228','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2229:default:*','ff.bill.p2229','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2229:environment:development','ff.bill.p2229','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2229:environment:test','ff.bill.p2229','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2230:default:*','ff.bill.p2230','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2230:environment:development','ff.bill.p2230','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2230:environment:test','ff.bill.p2230','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2231:default:*','ff.bill.p2231','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2231:environment:development','ff.bill.p2231','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2231:environment:test','ff.bill.p2231','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2232:default:*','ff.bill.p2232','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2232:environment:development','ff.bill.p2232','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2232:environment:test','ff.bill.p2232','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2233:default:*','ff.bill.p2233','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2233:environment:development','ff.bill.p2233','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2233:environment:test','ff.bill.p2233','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2234:default:*','ff.bill.p2234','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2234:environment:development','ff.bill.p2234','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2234:environment:test','ff.bill.p2234','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2235:default:*','ff.bill.p2235','default','*',0,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2235:environment:development','ff.bill.p2235','environment','development',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration'),
('ff.bill.p2235:environment:test','ff.bill.p2235','environment','test',1,'20261231113000_bill_client_billing','2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
-- Who approves which paper of client billing. ERP-144 adds the other papers; Step 24 may change them.
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('BILL_MB:1','BILL_MB',1,'[{"code":"SE","role":"SE","label":"Site Engineer"},{"code":"BILLMGR","role":"BILLMGR","label":"Billing and Commercial Manager"}]',1,'2026-12-31','migration','2026-12-31','migration'),
('CLIENT_BILL:1','CLIENT_BILL',1,'[{"code":"BILLMGR","role":"BILLMGR","label":"Billing and Commercial Manager"},{"code":"PM","role":"PM","label":"Project Manager"},{"code":"PD","role":"PD","label":"Project Director","when":{"any":[{"field":"final","equals":true},{"field":"override","equals":true}]},"reason":"Not a final bill and no gate override"}]',1,'2026-12-31','migration','2026-12-31','migration'),
('BILL_CERTIFICATION:1','BILL_CERTIFICATION',1,'[{"code":"BILLMGR","role":"BILLMGR","label":"Billing and Commercial Manager"},{"code":"PM","role":"PM","label":"Project Manager"}]',1,'2026-12-31','migration','2026-12-31','migration'),
('BILL_RECEIPT:1','BILL_RECEIPT',1,'[{"code":"ACCMGR","role":"ACCMGR","label":"Accounts Manager"}]',1,'2026-12-31','migration','2026-12-31','migration'),
('BILL_OVERRIDE:1','BILL_OVERRIDE',1,'[{"code":"PD","role":"PD","label":"Project Director"}]',1,'2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_signoff_chains(id,report_key,generated_by_role,approved_by_role,authorised_by_role,created_at,created_by,updated_at,updated_by) VALUES ('default-client_billing','client_billing','QS','BILLMGR','PM','2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
-- The menu in the order of the work. A page that a later prompt builds shows only when
-- it is there (src/shared/billPages.js).
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/bill/home','Client billing',10,'Client billing dashboard','bill.home.view','erp.group.commercial','ff.bill.p2211',1,31,'2026-12-31','2026-12-31','migration','migration'),
('/bill/portal','Client billing',10,'Billing portal','bill.portal.view','erp.group.commercial','ff.bill.p2223',1,32,'2026-12-31','2026-12-31','migration','migration'),
('/bill/terms','Client billing',10,'Contract billing terms','bill.home.view','erp.group.commercial','ff.bill.p2212',1,33,'2026-12-31','2026-12-31','migration','migration'),
('/bill/mb-entries','Client billing',10,'Client measurement book','bill.mb.view','erp.group.commercial','ff.bill.p2213',1,34,'2026-12-31','2026-12-31','migration','migration'),
('/bill/client-bills','Client billing',10,'Bills (RA and stage)','bill.home.view','erp.group.commercial','ff.bill.p2214',1,35,'2026-12-31','2026-12-31','migration','migration'),
('/bill/deductions','Client billing',10,'Deductions and advances','bill.home.view','erp.group.commercial','ff.bill.p2215',1,36,'2026-12-31','2026-12-31','migration','migration'),
('/bill/price-variation','Client billing',10,'Price variation','bill.home.view','erp.group.commercial','ff.bill.p2216',1,37,'2026-12-31','2026-12-31','migration','migration'),
('/bill/deviations','Client billing',10,'Deviations and extra items','bill.home.view','erp.group.commercial','ff.bill.p2217',1,38,'2026-12-31','2026-12-31','migration','migration'),
('/bill/tracker','Client billing',10,'Certification and payments','bill.home.view','erp.group.commercial','ff.bill.p2218',1,39,'2026-12-31','2026-12-31','migration','migration'),
('/bill/tax-invoices','Client billing',10,'Tax invoices','bill.home.view','erp.group.commercial','ff.bill.p2219',1,40,'2026-12-31','2026-12-31','migration','migration'),
('/bill/guarantees','Client billing',10,'Guarantees and retention','bill.home.view','erp.group.commercial','ff.bill.p2220',1,41,'2026-12-31','2026-12-31','migration','migration'),
('/bill/back-to-back','Client billing',10,'Back-to-back','bill.home.view','erp.group.commercial','ff.bill.p2221',1,42,'2026-12-31','2026-12-31','migration','migration'),
('/bill/final','Client billing',10,'Final bill','bill.home.view','erp.group.commercial','ff.bill.p2222',1,43,'2026-12-31','2026-12-31','migration','migration'),
('/bill/approvals','Client billing',10,'Billing approvals','bill.home.view','erp.group.commercial','ff.bill.p2224',1,44,'2026-12-31','2026-12-31','migration','migration'),
('/bill/reports','Client billing',10,'Billing reports','bill.report.view','erp.group.commercial','ff.bill.p2225',1,45,'2026-12-31','2026-12-31','migration','migration'),
('/bill/settings','Client billing',10,'Client billing settings and options','bill.settings.edit','erp.group.commercial','ff.bill.p2210',1,46,'2026-12-31','2026-12-31','migration','migration') ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET group_name='More billing pages',group_order=10,position=position+60,menu=1,updated_at='2026-12-31',updated_by='migration' WHERE id IN ('/bill/advances','/bill/retention');
UPDATE ui_navigation_entries SET menu=0,updated_at='2026-12-31',updated_by='migration' WHERE id='/billing';
