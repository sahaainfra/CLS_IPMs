-- Drawings approvals (ERP-087): the check of the document and the answer of the
-- client stand as steps of the chain, and an issued revision can be withdrawn.
-- A revision stays usable until its withdrawal has the last approval.
CREATE TABLE IF NOT EXISTS engg_withdrawals (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 revision_id TEXT NOT NULL REFERENCES engg_drawing_revisions(id),
 reason TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','APPROVED')),
 sent_back TEXT,
 approved_at TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS engg_withdrawals_scope_idx ON engg_withdrawals(company_id,project_id);
CREATE INDEX IF NOT EXISTS engg_withdrawals_project_id_idx ON engg_withdrawals(project_id);
CREATE UNIQUE INDEX IF NOT EXISTS engg_withdrawals_revision_key ON engg_withdrawals(revision_id) WHERE deleted_at IS NULL;
-- Who opened or downloaded the file of a revision, and when.
CREATE TABLE IF NOT EXISTS engg_file_opens (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 revision_id TEXT NOT NULL REFERENCES engg_drawing_revisions(id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS engg_file_opens_scope_idx ON engg_file_opens(company_id,project_id);
CREATE INDEX IF NOT EXISTS engg_file_opens_project_id_idx ON engg_file_opens(project_id);
CREATE INDEX IF NOT EXISTS engg_file_opens_revision_idx ON engg_file_opens(revision_id,created_by,created_at);
-- Provisional until Step 24. A step with `recorded` takes its result from the
-- record when the paper is sent, and is never a task of a person.
UPDATE wf_definitions SET active=0 WHERE id IN ('ENGG_DRAWING_IFC:1','ENGG_TRANSMITTAL:1') AND created_by='migration' AND active=1;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('ENGG_DRAWING_IFC:2','ENGG_DRAWING_IFC',2,'[{"code":"DOC_CHECK","role":"DOCCTRL","label":"Document control check","recorded":"engg.docCheck","when":{"field":"docCheck","equals":"FAILED"},"reason":"Checked when it is sent"},{"code":"CLIENT","role":"DOCCTRL","label":"Client''s approval","recorded":"engg.clientAnswer","when":{"field":"clientAnswer","equals":"MISSING"},"reason":"The option is switched off"},{"code":"DESIGN","role":"DESIGN","label":"Design Coordinator"},{"code":"PM","role":"PM","label":"Project Manager"}]',0,'2027-01-02','migration','2027-01-02','migration'),
('ENGG_TRANSMITTAL:2','ENGG_TRANSMITTAL',2,'[{"code":"DOC_CHECK","role":"DOCCTRL","label":"Document control check","recorded":"engg.docCheck","when":{"field":"docCheck","equals":"FAILED"},"reason":"Checked when it is sent"},{"code":"DESIGN","role":"DESIGN","label":"Design Coordinator"}]',0,'2027-01-02','migration','2027-01-02','migration'),
('ENGG_WITHDRAWAL:1','ENGG_WITHDRAWAL',1,'[{"code":"DESIGN","role":"DESIGN","label":"Design Coordinator"},{"code":"PM","role":"PM","label":"Project Manager"}]',1,'2027-01-02','migration','2027-01-02','migration') ON CONFLICT DO NOTHING;
UPDATE wf_definitions SET active=1 WHERE id IN ('ENGG_DRAWING_IFC:2','ENGG_TRANSMITTAL:2') AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_definitions d WHERE d.chain=wf_definitions.chain AND d.active=1);
UPDATE ui_navigation_entries SET permission='engg.drawing.view',updated_at='2027-01-02',updated_by='migration' WHERE id='/engg/approvals';
