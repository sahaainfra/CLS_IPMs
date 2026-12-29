-- ERP-074: a debit note keeps its working, its sending, the answer and the decision.
ALTER TABLE ctr_debit_notes ADD COLUMN asked_paise INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ctr_debit_notes ADD COLUMN tax_paise INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ctr_debit_notes ADD COLUMN detail TEXT;
ALTER TABLE ctr_debit_notes ADD COLUMN wbs_code TEXT;
ALTER TABLE ctr_debit_notes ADD COLUMN source_type TEXT;
ALTER TABLE ctr_debit_notes ADD COLUMN source_id TEXT;
ALTER TABLE ctr_debit_notes ADD COLUMN sent_by TEXT;
ALTER TABLE ctr_debit_notes ADD COLUMN sent_at TEXT;
ALTER TABLE ctr_debit_notes ADD COLUMN answer_due_at TEXT;
ALTER TABLE ctr_debit_notes ADD COLUMN representative TEXT;
ALTER TABLE ctr_debit_notes ADD COLUMN masked_mobile TEXT;
ALTER TABLE ctr_debit_notes ADD COLUMN code_check TEXT;
ALTER TABLE ctr_debit_notes ADD COLUMN code_at TEXT;
ALTER TABLE ctr_debit_notes ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ctr_debit_notes ADD COLUMN decision TEXT CHECK(decision IN ('UPHELD','REDUCED','CANCELLED'));
ALTER TABLE ctr_debit_notes ADD COLUMN decision_words TEXT;
ALTER TABLE ctr_debit_notes ADD COLUMN decided_by TEXT;
ALTER TABLE ctr_debit_notes ADD COLUMN decided_at TEXT;
ALTER TABLE ctr_debit_notes ADD COLUMN history TEXT;
UPDATE ctr_debit_notes SET asked_paise=amount_paise WHERE asked_paise=0;
-- One live note for one quality or safety record.
CREATE UNIQUE INDEX IF NOT EXISTS ctr_debit_notes_source_idx ON ctr_debit_notes(company_id,source_type,source_id) WHERE source_id IS NOT NULL AND state<>'CANCELLED' AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ctr_debit_notes_answer_due_idx ON ctr_debit_notes(state,answer_due_at);
-- The cost of putting work right, and whether it came back in a bill.
ALTER TABLE qa_ncrs ADD COLUMN rectification_paise INTEGER CHECK(rectification_paise>=0);
ALTER TABLE qa_ncrs ADD COLUMN backcharge_paise INTEGER CHECK(backcharge_paise>=0);
ALTER TABLE qa_ncrs ADD COLUMN backcharge_status TEXT CHECK(backcharge_status IN ('PENDING','POSTED'));
ALTER TABLE qa_ncrs ADD COLUMN backcharge_reason TEXT;
CREATE TABLE IF NOT EXISTS hse_observations (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 day TEXT NOT NULL,
 location TEXT NOT NULL,
 finding TEXT NOT NULL,
 severity TEXT NOT NULL,
 responsible_type TEXT NOT NULL DEFAULT 'SUBCONTRACTOR',
 responsible_id TEXT REFERENCES mdm_catalog(id),
 penalty_paise INTEGER NOT NULL DEFAULT 0 CHECK(penalty_paise>=0),
 penalty_reason TEXT,
 recovery_status TEXT CHECK(recovery_status IN ('PENDING','POSTED')),
 recovery_reason TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS hse_observations_scope_idx ON hse_observations(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_observations_project_id_idx ON hse_observations(project_id);
CREATE INDEX IF NOT EXISTS hse_observations_responsible_id_idx ON hse_observations(responsible_id);
-- A note for delay is made by the Project Manager: the Project Director decides it.
UPDATE wf_definitions SET active=0 WHERE id='CTR_DEBIT_NOTE:1';
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by)
 VALUES ('CTR_DEBIT_NOTE:2','CTR_DEBIT_NOTE',2,'[{"code": "PM", "role": "PM", "label": "Project Manager", "when": {"field": "makerRole", "except": "PM"}, "reason": "maker is the Project Manager"}, {"code": "PD", "role": "PD", "label": "Project Director", "when": {"field": "amount", "min": 10000000}, "reason": "Below ₹1 lakh"}]',1,'2026-12-29','migration','2026-12-29','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/debit-notes',group_name,group_order,'Debit notes','ctr.debitnote.view','folder','ff.ctr.p1713',1,43,'2026-12-29','2026-12-29','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/debit-notes/new',group_name,group_order,'New debit note','ctr.debitnote.create','folder','ff.ctr.p1713',0,44,'2026-12-29','2026-12-29','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
