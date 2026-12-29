-- Workers and training (ERP-119): the scans of the gate, the induction of each site with its
-- sessions and questions, the plan of the toolbox talks, and our labour papers per project.
-- What a new worker is told at a site, in three languages, with its questions. A change is a
-- new revision. texts_json: { en, te, hi: { emergency, assembly, permits, penalties } }.
-- questions_json: [{ text: { en, te, hi }, options: [{ en, te, hi }], answer }]. The pass mark
-- and the days that an induction counts are entered; the ERP has no value of its own.
CREATE TABLE IF NOT EXISTS hse_induction_contents (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 revision INTEGER NOT NULL,
 texts_json TEXT NOT NULL CHECK(json_valid(texts_json)),
 questions_json TEXT NOT NULL CHECK(json_valid(questions_json)),
 pass_percent INTEGER NOT NULL CHECK(pass_percent BETWEEN 1 AND 100),
 valid_days INTEGER NOT NULL CHECK(valid_days BETWEEN 1 AND 1826),
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','REPLACED')),
 UNIQUE(company_id,project_id,revision),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- A time and a place where new workers are inducted.
CREATE TABLE IF NOT EXISTS hse_induction_sessions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 held_at TEXT NOT NULL,
 place TEXT NOT NULL,
 trainer_id TEXT NOT NULL REFERENCES iam_users(id),
 state TEXT NOT NULL DEFAULT 'PLANNED' CHECK(state IN ('PLANNED','CANCELLED')),
 cancel_reason TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- Who comes to it, and how the questions went. The gate books a worker that it refused.
CREATE TABLE IF NOT EXISTS hse_induction_bookings (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 session_id TEXT NOT NULL REFERENCES hse_induction_sessions(id),
 worker_id TEXT NOT NULL REFERENCES hse_workers(id),
 state TEXT NOT NULL DEFAULT 'BOOKED' CHECK(state IN ('BOOKED','PASSED','FAILED')),
 content_id TEXT REFERENCES hse_induction_contents(id),
 language TEXT CHECK(language IN ('en','te','hi')),
 answers_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(answers_json)),
 score_percent INTEGER CHECK(score_percent BETWEEN 0 AND 100),
 signature_file_id TEXT REFERENCES core_files(id),
 induction_id TEXT REFERENCES hse_inductions(id),
 UNIQUE(session_id,worker_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- Every card that was read at the gate. The last one of a worker on a day counts: Allowed is
-- present for work, Refused is not. worker_id is empty for a card that nobody knows here.
-- inducted: a valid induction at that moment. shown_result is what a phone without signal said.
CREATE TABLE IF NOT EXISTS hse_gate_scans (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 at TEXT NOT NULL,
 day TEXT NOT NULL,
 code TEXT NOT NULL,
 worker_id TEXT REFERENCES hse_workers(id),
 result TEXT NOT NULL CHECK(result IN ('ALLOWED','REFUSED')),
 inducted INTEGER NOT NULL DEFAULT 0 CHECK(inducted IN (0,1)),
 reasons_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(reasons_json)),
 marks_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(marks_json)),
 session_id TEXT REFERENCES hse_induction_sessions(id),
 shown_result TEXT CHECK(shown_result IN ('ALLOWED','REFUSED')),
 entered_offline INTEGER NOT NULL DEFAULT 0 CHECK(entered_offline IN (0,1)),
 made_at TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The plan of the talks: what is spoken about on a day, for the whole site or for one crew.
CREATE TABLE IF NOT EXISTS hse_toolbox_topics (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 day TEXT NOT NULL,
 crew TEXT,
 topic TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- Our own labour papers of a project. A renewal replaces the paper before it and goes to the
-- client again. valid_to is empty for a registration that does not end.
CREATE TABLE IF NOT EXISTS hse_labour_documents (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 kind TEXT NOT NULL CHECK(kind IN ('LABOUR_LICENCE','EPFO','ESIC','BOCW_REGISTRATION','INSURANCE')),
 cover TEXT NOT NULL DEFAULT '' CHECK(cover IN ('','EMPLOYEES_COMPENSATION','CONTRACTORS_ALL_RISK')),
 number TEXT NOT NULL,
 authority TEXT NOT NULL,
 valid_to TEXT,
 file_id TEXT REFERENCES core_files(id),
 renewal_applied_on TEXT,
 submitted_on TEXT,
 submitted_by TEXT REFERENCES iam_users(id),
 receipt_file_id TEXT REFERENCES core_files(id),
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','REPLACED')),
 CHECK((kind='INSURANCE')=(cover<>'')),
 CHECK((submitted_on IS NULL)=(submitted_by IS NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- Where an induction came from, the refresher of a certificate that is over, the crew of a talk
-- and what its topic was taken from.
ALTER TABLE hse_inductions ADD COLUMN session_id TEXT REFERENCES hse_induction_sessions(id);
ALTER TABLE hse_inductions ADD COLUMN content_id TEXT REFERENCES hse_induction_contents(id);
ALTER TABLE hse_inductions ADD COLUMN score_percent INTEGER CHECK(score_percent BETWEEN 0 AND 100);
ALTER TABLE hse_worker_certs ADD COLUMN refresher_on TEXT;
ALTER TABLE hse_toolbox_talks ADD COLUMN crew TEXT;
ALTER TABLE hse_toolbox_talks ADD COLUMN source_type TEXT CHECK(source_type IN ('PLAN','OBSERVATION','INCIDENT'));
ALTER TABLE hse_toolbox_talks ADD COLUMN source_id TEXT;
CREATE INDEX IF NOT EXISTS hse_induction_contents_scope_idx ON hse_induction_contents(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_induction_contents_project_id_idx ON hse_induction_contents(project_id);
CREATE INDEX IF NOT EXISTS hse_induction_sessions_scope_idx ON hse_induction_sessions(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_induction_sessions_project_id_idx ON hse_induction_sessions(project_id);
CREATE INDEX IF NOT EXISTS hse_induction_sessions_trainer_id_idx ON hse_induction_sessions(trainer_id);
CREATE INDEX IF NOT EXISTS hse_induction_bookings_scope_idx ON hse_induction_bookings(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_induction_bookings_project_id_idx ON hse_induction_bookings(project_id);
CREATE INDEX IF NOT EXISTS hse_induction_bookings_worker_id_idx ON hse_induction_bookings(worker_id);
CREATE INDEX IF NOT EXISTS hse_induction_bookings_content_id_idx ON hse_induction_bookings(content_id);
CREATE INDEX IF NOT EXISTS hse_induction_bookings_signature_file_id_idx ON hse_induction_bookings(signature_file_id);
CREATE INDEX IF NOT EXISTS hse_induction_bookings_induction_id_idx ON hse_induction_bookings(induction_id);
CREATE INDEX IF NOT EXISTS hse_gate_scans_scope_idx ON hse_gate_scans(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_gate_scans_project_id_idx ON hse_gate_scans(project_id);
CREATE INDEX IF NOT EXISTS hse_gate_scans_worker_id_idx ON hse_gate_scans(worker_id);
CREATE INDEX IF NOT EXISTS hse_gate_scans_session_id_idx ON hse_gate_scans(session_id);
CREATE INDEX IF NOT EXISTS hse_toolbox_topics_scope_idx ON hse_toolbox_topics(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_toolbox_topics_project_id_idx ON hse_toolbox_topics(project_id);
CREATE INDEX IF NOT EXISTS hse_labour_documents_scope_idx ON hse_labour_documents(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_labour_documents_project_id_idx ON hse_labour_documents(project_id);
CREATE INDEX IF NOT EXISTS hse_labour_documents_file_id_idx ON hse_labour_documents(file_id);
CREATE INDEX IF NOT EXISTS hse_labour_documents_submitted_by_idx ON hse_labour_documents(submitted_by);
CREATE INDEX IF NOT EXISTS hse_labour_documents_receipt_file_id_idx ON hse_labour_documents(receipt_file_id);
CREATE INDEX IF NOT EXISTS hse_inductions_session_id_idx ON hse_inductions(session_id);
CREATE INDEX IF NOT EXISTS hse_inductions_content_id_idx ON hse_inductions(content_id);
CREATE INDEX IF NOT EXISTS hse_gate_scans_day_idx ON hse_gate_scans(project_id,day,worker_id,at);
CREATE INDEX IF NOT EXISTS hse_induction_sessions_time_idx ON hse_induction_sessions(project_id,held_at);
CREATE INDEX IF NOT EXISTS hse_workers_party_idx ON hse_workers(project_id,subcontractor_id,state);
-- One induction in force at a site, one paper in force of each kind.
CREATE UNIQUE INDEX IF NOT EXISTS hse_induction_contents_active_key ON hse_induction_contents(company_id,project_id) WHERE state='ACTIVE' AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS hse_labour_documents_active_key ON hse_labour_documents(company_id,project_id,kind,cover) WHERE state='ACTIVE' AND deleted_at IS NULL;
-- The pages stand behind Workers and training in the menu.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/hse/gate','Safety',8,'Worker gate','hse.worker.view','site','ff.hse.p2105',1,14.2,'2027-01-02','2027-01-02','migration','migration'),
('/hse/induction','Safety',8,'Safety induction','hse.worker.view','site','ff.hse.p2105',1,14.4,'2027-01-02','2027-01-02','migration','migration'),
('/hse/toolbox','Safety',8,'Toolbox talks','hse.worker.view','site','ff.hse.p2105',1,14.6,'2027-01-02','2027-01-02','migration','migration'),
('/hse/labour-documents','Safety',8,'Labour documents','hse.labour_document.view','site','ff.hse.p2105',1,14.8,'2027-01-02','2027-01-02','migration','migration') ON CONFLICT DO NOTHING;
-- A talk is held by the supervisor of the crew too: the numbers follow the right of the talk.
UPDATE core_number_series SET create_permission='hse.talk.create' WHERE series='TBT' AND create_permission='hse.worker.create';
