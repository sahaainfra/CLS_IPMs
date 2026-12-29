-- Drawings (Step 18): the register with its revisions and links, releases to the
-- site, transmittals, controlled copies, technical queries, design submittals,
-- the use log and the options.
INSERT INTO iam_roles(id,designation,scope,created_at,created_by,updated_at,updated_by) VALUES
('DOCCTRL','Document Controller','standard','2026-12-30','migration','2026-12-30','migration'),
('DESIGN','Design Coordinator','standard','2026-12-30','migration','2026-12-30','migration'),
('SUPERVISOR','Site Supervisor','standard','2026-12-30','migration','2026-12-30','migration') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS engg_drawings (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 drawing_no TEXT NOT NULL,
 title TEXT NOT NULL,
 discipline TEXT NOT NULL CHECK(discipline IN ('STR','ARC','MEP','CIV','GEN')),
 package TEXT,
 location TEXT,
 scale TEXT,
 sheet_size TEXT,
 originator_id TEXT REFERENCES mdm_catalog(id),
 current_revision_id TEXT REFERENCES engg_drawing_revisions(id),
 UNIQUE(company_id,drawing_no),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- status_code is what the drawing was issued for. state is where this revision
-- stands with us. The site uses an IFC revision that is APPROVED and released.
CREATE TABLE IF NOT EXISTS engg_drawing_revisions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 drawing_id TEXT NOT NULL REFERENCES engg_drawings(id),
 revision TEXT NOT NULL,
 sequence INTEGER NOT NULL CHECK(sequence>=0),
 status_code TEXT NOT NULL CHECK(status_code IN ('IFR','IFA','IFC','AB')),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','APPROVED','WITHDRAWN')),
 source TEXT NOT NULL DEFAULT 'RECEIVED' CHECK(source IN ('RECEIVED','EARLIER')),
 received_on TEXT,
 note TEXT,
 sent_back TEXT,
 file_id TEXT REFERENCES core_files(id),
 client_response TEXT CHECK(client_response IN ('A','B','C','D')),
 client_response_at TEXT,
 client_response_note TEXT,
 issued_at TEXT,
 released_at TEXT,
 released_by TEXT,
 superseded_at TEXT,
 superseded_by_id TEXT REFERENCES engg_drawing_revisions(id),
 withdrawn_at TEXT,
 withdrawn_reason TEXT,
 UNIQUE(drawing_id,revision),
 UNIQUE(drawing_id,sequence),
 CHECK(released_at IS NULL OR state IN ('APPROVED','WITHDRAWN')),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- needed=1: the look-ahead or the programme waits for this drawing, from the
-- revision named in needed_revision when one is named.
CREATE TABLE IF NOT EXISTS engg_drawing_links (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 drawing_id TEXT NOT NULL REFERENCES engg_drawings(id),
 kind TEXT NOT NULL CHECK(kind IN ('WBS','LOCATION','BOQ','ACTIVITY','CONSTRAINT')),
 code TEXT NOT NULL,
 name TEXT NOT NULL,
 needed INTEGER NOT NULL DEFAULT 0 CHECK(needed IN (0,1)),
 needed_revision TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS engg_releases (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 revision_id TEXT NOT NULL REFERENCES engg_drawing_revisions(id),
 scope TEXT NOT NULL CHECK(scope IN ('PROJECT','WBS')),
 wbs_codes TEXT NOT NULL DEFAULT '[]',
 note TEXT,
 superseded TEXT NOT NULL DEFAULT '[]',
 released_at TEXT NOT NULL,
 released_by TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS engg_transmittals (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 direction TEXT NOT NULL CHECK(direction IN ('OUT','IN')),
 purpose TEXT NOT NULL CHECK(purpose IN ('APPROVAL','CONSTRUCTION','INFORMATION')),
 party_kind TEXT NOT NULL CHECK(party_kind IN ('CLIENT','CONSULTANT','SITE','SUBCONTRACTOR')),
 partner_id TEXT REFERENCES mdm_catalog(id),
 party_name TEXT NOT NULL,
 contact TEXT,
 subject TEXT NOT NULL,
 priority TEXT CHECK(priority IN ('CRITICAL','HIGH','MEDIUM','LOW')),
 sent_on TEXT,
 due_on TEXT,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','SENT','ANSWERED','RECEIVED','WITHDRAWN')),
 sent_back TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS engg_transmittal_items (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 transmittal_id TEXT NOT NULL REFERENCES engg_transmittals(id),
 revision_id TEXT NOT NULL REFERENCES engg_drawing_revisions(id),
 position INTEGER NOT NULL CHECK(position>0),
 response_code TEXT CHECK(response_code IN ('A','B','C','D')),
 response_on TEXT,
 response_note TEXT,
 UNIQUE(transmittal_id,revision_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- Every answer that came, also when a later one replaced it.
CREATE TABLE IF NOT EXISTS engg_transmittal_responses (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 item_id TEXT NOT NULL REFERENCES engg_transmittal_items(id),
 code TEXT NOT NULL CHECK(code IN ('A','B','C','D')),
 responded_on TEXT NOT NULL,
 responded_by TEXT,
 note TEXT,
 file_id TEXT REFERENCES core_files(id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- One controlled copy of one revision with one holder: a person who signs in,
-- or a firm whose copy the Document Controller follows up.
CREATE TABLE IF NOT EXISTS engg_copies (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 revision_id TEXT NOT NULL REFERENCES engg_drawing_revisions(id),
 transmittal_id TEXT REFERENCES engg_transmittals(id),
 holder_id TEXT REFERENCES iam_users(id),
 partner_id TEXT REFERENCES mdm_catalog(id),
 holder_name TEXT NOT NULL,
 place TEXT,
 sent_at TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'SENT' CHECK(state IN ('SENT','ACKNOWLEDGED','SUPERSEDED')),
 acknowledged_at TEXT,
 acknowledged_by TEXT,
 device TEXT CHECK(device IN ('WEB','PHONE')),
 photo_id TEXT REFERENCES core_files(id),
 superseded_at TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- Engineering queries: Request for Information, called Technical query (TQ) on
-- every page. The Request for Inspection of the site is another paper.
CREATE TABLE IF NOT EXISTS engg_rfis (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 question TEXT NOT NULL,
 proposal TEXT,
 wbs_code TEXT,
 location TEXT,
 activity_code TEXT,
 drawing_refs_json TEXT NOT NULL DEFAULT '[]',
 priority TEXT NOT NULL CHECK(priority IN ('CRITICAL','HIGH','MEDIUM','LOW')),
 holds_activity INTEGER NOT NULL DEFAULT 0 CHECK(holds_activity IN (0,1)),
 designer_id TEXT REFERENCES mdm_catalog(id),
 raised_on TEXT NOT NULL,
 due_on TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','WITH_DESIGNER','ANSWERED','CLOSING','CLOSED','WITHDRAWN')),
 sent_back TEXT,
 issued_at TEXT,
 answer TEXT,
 answered_on TEXT,
 answered_by TEXT,
 change_revision_id TEXT REFERENCES engg_drawing_revisions(id),
 no_drawing_change INTEGER NOT NULL DEFAULT 0 CHECK(no_drawing_change IN (0,1)),
 closed_at TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- What the designers still have to give, before it is a drawing in the register.
CREATE TABLE IF NOT EXISTS engg_deliverables (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL,
 title TEXT NOT NULL,
 discipline TEXT NOT NULL CHECK(discipline IN ('STR','ARC','MEP','CIV','GEN')),
 package TEXT,
 designer_id TEXT REFERENCES mdm_catalog(id),
 drawing_id TEXT REFERENCES engg_drawings(id),
 planned_ifr TEXT,
 planned_ifa TEXT,
 planned_ifc TEXT,
 weight_bp INTEGER NOT NULL DEFAULT 0 CHECK(weight_bp>=0),
 hold_reason TEXT,
 UNIQUE(company_id,project_id,code),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS engg_design_submittals (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 deliverable_id TEXT REFERENCES engg_deliverables(id),
 drawing_id TEXT REFERENCES engg_drawings(id),
 revision_id TEXT REFERENCES engg_drawing_revisions(id),
 package TEXT,
 discipline TEXT,
 designer_id TEXT NOT NULL REFERENCES mdm_catalog(id),
 proof_id TEXT REFERENCES mdm_catalog(id),
 stage TEXT NOT NULL CHECK(stage IN ('FROM_DESIGNER','OUR_CHECK','PROOF_CHECK','VETTED','WITH_CLIENT','CLIENT_APPROVED','IFC')),
 cycle INTEGER NOT NULL DEFAULT 0 CHECK(cycle>=0),
 since_on TEXT,
 due_on TEXT,
 planned TEXT NOT NULL DEFAULT '{}',
 waits_for_id TEXT REFERENCES engg_rfis(id),
 UNIQUE(company_id,reference),
 CHECK(deliverable_id IS NOT NULL OR drawing_id IS NOT NULL),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS engg_dsp_stages (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 submittal_id TEXT NOT NULL REFERENCES engg_design_submittals(id),
 cycle INTEGER NOT NULL CHECK(cycle>0),
 position INTEGER NOT NULL CHECK(position>0),
 stage TEXT NOT NULL CHECK(stage IN ('FROM_DESIGNER','OUR_CHECK','PROOF_CHECK','VETTED','WITH_CLIENT','CLIENT_APPROVED','IFC')),
 entered_on TEXT NOT NULL,
 left_on TEXT,
 person_id TEXT REFERENCES iam_users(id),
 party TEXT,
 transmittal_id TEXT REFERENCES engg_transmittals(id),
 response_code TEXT CHECK(response_code IN ('A','B','C','D')),
 comment_count INTEGER NOT NULL DEFAULT 0 CHECK(comment_count>=0),
 note TEXT,
 UNIQUE(submittal_id,position),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The comment sheet of a revision: what a reviewer wrote and what we answered.
CREATE TABLE IF NOT EXISTS engg_crs (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 revision_id TEXT NOT NULL REFERENCES engg_drawing_revisions(id),
 stage_id TEXT REFERENCES engg_dsp_stages(id),
 position INTEGER NOT NULL CHECK(position>0),
 party TEXT NOT NULL,
 comment TEXT NOT NULL,
 answer TEXT,
 answered_on TEXT,
 state TEXT NOT NULL DEFAULT 'OPEN' CHECK(state IN ('OPEN','RESPONDED','CLOSED')),
 closed_on TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- Every time a record named a drawing. The number and the revision are kept as
-- they were, also when the drawing is renamed.
CREATE TABLE IF NOT EXISTS engg_drawing_uses (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 source_module TEXT NOT NULL,
 source_type TEXT NOT NULL,
 source_id TEXT,
 source_no TEXT,
 drawing_id TEXT NOT NULL REFERENCES engg_drawings(id),
 revision_id TEXT NOT NULL REFERENCES engg_drawing_revisions(id),
 drawing_no TEXT NOT NULL,
 revision TEXT NOT NULL,
 used_at TEXT NOT NULL,
 used_by TEXT NOT NULL REFERENCES iam_users(id),
 result TEXT NOT NULL CHECK(result IN ('OK','REFUSED')),
 reason TEXT CHECK(reason IN ('SUPERSEDED','NOT_IFC','NOT_ISSUED','WITHDRAWN','OTHER_PROJECT')),
 words TEXT,
 superseded_at TEXT,
 CHECK(result='OK' OR reason IS NOT NULL),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS engg_options (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 key TEXT NOT NULL,
 value TEXT NOT NULL,
 reason TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS engg_drawings_scope_idx ON engg_drawings(company_id,project_id);
CREATE INDEX IF NOT EXISTS engg_drawings_project_id_idx ON engg_drawings(project_id);
CREATE INDEX IF NOT EXISTS engg_drawings_originator_id_idx ON engg_drawings(originator_id);
CREATE INDEX IF NOT EXISTS engg_drawings_current_revision_id_idx ON engg_drawings(current_revision_id);
CREATE INDEX IF NOT EXISTS engg_drawing_revisions_scope_idx ON engg_drawing_revisions(company_id,project_id);
CREATE INDEX IF NOT EXISTS engg_drawing_revisions_project_id_idx ON engg_drawing_revisions(project_id);
CREATE INDEX IF NOT EXISTS engg_drawing_revisions_drawing_id_idx ON engg_drawing_revisions(drawing_id);
CREATE INDEX IF NOT EXISTS engg_drawing_revisions_file_id_idx ON engg_drawing_revisions(file_id);
CREATE INDEX IF NOT EXISTS engg_drawing_revisions_superseded_by_id_idx ON engg_drawing_revisions(superseded_by_id);
CREATE INDEX IF NOT EXISTS engg_drawing_links_scope_idx ON engg_drawing_links(company_id,project_id);
CREATE INDEX IF NOT EXISTS engg_drawing_links_project_id_idx ON engg_drawing_links(project_id);
CREATE INDEX IF NOT EXISTS engg_drawing_links_drawing_id_idx ON engg_drawing_links(drawing_id);
CREATE INDEX IF NOT EXISTS engg_releases_scope_idx ON engg_releases(company_id,project_id);
CREATE INDEX IF NOT EXISTS engg_releases_project_id_idx ON engg_releases(project_id);
CREATE INDEX IF NOT EXISTS engg_releases_revision_id_idx ON engg_releases(revision_id);
CREATE INDEX IF NOT EXISTS engg_transmittals_scope_idx ON engg_transmittals(company_id,project_id);
CREATE INDEX IF NOT EXISTS engg_transmittals_project_id_idx ON engg_transmittals(project_id);
CREATE INDEX IF NOT EXISTS engg_transmittals_partner_id_idx ON engg_transmittals(partner_id);
CREATE INDEX IF NOT EXISTS engg_transmittal_items_scope_idx ON engg_transmittal_items(company_id,project_id);
CREATE INDEX IF NOT EXISTS engg_transmittal_items_project_id_idx ON engg_transmittal_items(project_id);
CREATE INDEX IF NOT EXISTS engg_transmittal_items_transmittal_id_idx ON engg_transmittal_items(transmittal_id);
CREATE INDEX IF NOT EXISTS engg_transmittal_items_revision_id_idx ON engg_transmittal_items(revision_id);
CREATE INDEX IF NOT EXISTS engg_transmittal_responses_scope_idx ON engg_transmittal_responses(company_id,project_id);
CREATE INDEX IF NOT EXISTS engg_transmittal_responses_project_id_idx ON engg_transmittal_responses(project_id);
CREATE INDEX IF NOT EXISTS engg_transmittal_responses_item_id_idx ON engg_transmittal_responses(item_id);
CREATE INDEX IF NOT EXISTS engg_transmittal_responses_file_id_idx ON engg_transmittal_responses(file_id);
CREATE INDEX IF NOT EXISTS engg_copies_scope_idx ON engg_copies(company_id,project_id);
CREATE INDEX IF NOT EXISTS engg_copies_project_id_idx ON engg_copies(project_id);
CREATE INDEX IF NOT EXISTS engg_copies_revision_id_idx ON engg_copies(revision_id);
CREATE INDEX IF NOT EXISTS engg_copies_transmittal_id_idx ON engg_copies(transmittal_id);
CREATE INDEX IF NOT EXISTS engg_copies_holder_id_idx ON engg_copies(holder_id);
CREATE INDEX IF NOT EXISTS engg_copies_partner_id_idx ON engg_copies(partner_id);
CREATE INDEX IF NOT EXISTS engg_copies_photo_id_idx ON engg_copies(photo_id);
CREATE INDEX IF NOT EXISTS engg_rfis_scope_idx ON engg_rfis(company_id,project_id);
CREATE INDEX IF NOT EXISTS engg_rfis_project_id_idx ON engg_rfis(project_id);
CREATE INDEX IF NOT EXISTS engg_rfis_designer_id_idx ON engg_rfis(designer_id);
CREATE INDEX IF NOT EXISTS engg_rfis_change_revision_id_idx ON engg_rfis(change_revision_id);
CREATE INDEX IF NOT EXISTS engg_deliverables_scope_idx ON engg_deliverables(company_id,project_id);
CREATE INDEX IF NOT EXISTS engg_deliverables_project_id_idx ON engg_deliverables(project_id);
CREATE INDEX IF NOT EXISTS engg_deliverables_designer_id_idx ON engg_deliverables(designer_id);
CREATE INDEX IF NOT EXISTS engg_deliverables_drawing_id_idx ON engg_deliverables(drawing_id);
CREATE INDEX IF NOT EXISTS engg_design_submittals_scope_idx ON engg_design_submittals(company_id,project_id);
CREATE INDEX IF NOT EXISTS engg_design_submittals_project_id_idx ON engg_design_submittals(project_id);
CREATE INDEX IF NOT EXISTS engg_design_submittals_deliverable_id_idx ON engg_design_submittals(deliverable_id);
CREATE INDEX IF NOT EXISTS engg_design_submittals_drawing_id_idx ON engg_design_submittals(drawing_id);
CREATE INDEX IF NOT EXISTS engg_design_submittals_revision_id_idx ON engg_design_submittals(revision_id);
CREATE INDEX IF NOT EXISTS engg_design_submittals_designer_id_idx ON engg_design_submittals(designer_id);
CREATE INDEX IF NOT EXISTS engg_design_submittals_proof_id_idx ON engg_design_submittals(proof_id);
CREATE INDEX IF NOT EXISTS engg_design_submittals_waits_for_id_idx ON engg_design_submittals(waits_for_id);
CREATE INDEX IF NOT EXISTS engg_dsp_stages_scope_idx ON engg_dsp_stages(company_id,project_id);
CREATE INDEX IF NOT EXISTS engg_dsp_stages_project_id_idx ON engg_dsp_stages(project_id);
CREATE INDEX IF NOT EXISTS engg_dsp_stages_submittal_id_idx ON engg_dsp_stages(submittal_id);
CREATE INDEX IF NOT EXISTS engg_dsp_stages_person_id_idx ON engg_dsp_stages(person_id);
CREATE INDEX IF NOT EXISTS engg_dsp_stages_transmittal_id_idx ON engg_dsp_stages(transmittal_id);
CREATE INDEX IF NOT EXISTS engg_crs_scope_idx ON engg_crs(company_id,project_id);
CREATE INDEX IF NOT EXISTS engg_crs_project_id_idx ON engg_crs(project_id);
CREATE INDEX IF NOT EXISTS engg_crs_revision_id_idx ON engg_crs(revision_id);
CREATE INDEX IF NOT EXISTS engg_crs_stage_id_idx ON engg_crs(stage_id);
CREATE INDEX IF NOT EXISTS engg_drawing_uses_scope_idx ON engg_drawing_uses(company_id,project_id);
CREATE INDEX IF NOT EXISTS engg_drawing_uses_project_id_idx ON engg_drawing_uses(project_id);
CREATE INDEX IF NOT EXISTS engg_drawing_uses_drawing_id_idx ON engg_drawing_uses(drawing_id);
CREATE INDEX IF NOT EXISTS engg_drawing_uses_revision_id_idx ON engg_drawing_uses(revision_id);
CREATE INDEX IF NOT EXISTS engg_drawing_uses_used_by_idx ON engg_drawing_uses(used_by);
CREATE INDEX IF NOT EXISTS engg_options_scope_idx ON engg_options(company_id,project_id);
CREATE INDEX IF NOT EXISTS engg_options_project_id_idx ON engg_options(project_id);
CREATE INDEX IF NOT EXISTS engg_drawing_links_code_idx ON engg_drawing_links(company_id,kind,code);
CREATE INDEX IF NOT EXISTS engg_drawing_uses_source_idx ON engg_drawing_uses(company_id,source_module,source_type,source_id);
CREATE UNIQUE INDEX IF NOT EXISTS engg_drawing_links_key ON engg_drawing_links(drawing_id,kind,code) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS engg_options_key_key ON engg_options(company_id,key,coalesce(project_id,'')) WHERE deleted_at IS NULL;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.engg.p1101:default:*','ff.engg.p1101','default','*',0,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1101:environment:development','ff.engg.p1101','environment','development',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1101:environment:test','ff.engg.p1101','environment','test',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1102:default:*','ff.engg.p1102','default','*',0,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1102:environment:development','ff.engg.p1102','environment','development',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1102:environment:test','ff.engg.p1102','environment','test',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1103:default:*','ff.engg.p1103','default','*',0,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1103:environment:development','ff.engg.p1103','environment','development',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1103:environment:test','ff.engg.p1103','environment','test',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1104:default:*','ff.engg.p1104','default','*',0,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1104:environment:development','ff.engg.p1104','environment','development',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1104:environment:test','ff.engg.p1104','environment','test',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1105:default:*','ff.engg.p1105','default','*',0,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1105:environment:development','ff.engg.p1105','environment','development',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1105:environment:test','ff.engg.p1105','environment','test',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1801:default:*','ff.engg.p1801','default','*',0,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1801:environment:development','ff.engg.p1801','environment','development',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1801:environment:test','ff.engg.p1801','environment','test',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1802:default:*','ff.engg.p1802','default','*',0,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1802:environment:development','ff.engg.p1802','environment','development',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1802:environment:test','ff.engg.p1802','environment','test',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1803:default:*','ff.engg.p1803','default','*',0,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1803:environment:development','ff.engg.p1803','environment','development',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1803:environment:test','ff.engg.p1803','environment','test',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1804:default:*','ff.engg.p1804','default','*',0,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1804:environment:development','ff.engg.p1804','environment','development',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1804:environment:test','ff.engg.p1804','environment','test',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1805:default:*','ff.engg.p1805','default','*',0,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1805:environment:development','ff.engg.p1805','environment','development',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1805:environment:test','ff.engg.p1805','environment','test',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1806:default:*','ff.engg.p1806','default','*',0,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1806:environment:development','ff.engg.p1806','environment','development',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1806:environment:test','ff.engg.p1806','environment','test',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1807:default:*','ff.engg.p1807','default','*',0,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1807:environment:development','ff.engg.p1807','environment','development',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1807:environment:test','ff.engg.p1807','environment','test',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1808:default:*','ff.engg.p1808','default','*',0,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1808:environment:development','ff.engg.p1808','environment','development',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1808:environment:test','ff.engg.p1808','environment','test',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1809:default:*','ff.engg.p1809','default','*',0,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1809:environment:development','ff.engg.p1809','environment','development',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration'),
('ff.engg.p1809:environment:test','ff.engg.p1809','environment','test',1,'20261230081000_engg_drawings','2026-12-30','migration','2026-12-30','migration') ON CONFLICT DO NOTHING;
-- Who approves which paper, provisional until Step 24.
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('ENGG_DRAWING_IFC:1','ENGG_DRAWING_IFC',1,'[{"code":"DESIGN","role":"DESIGN","label":"Design Coordinator"},{"code":"PM","role":"PM","label":"Project Manager"}]',1,'2026-12-30','migration','2026-12-30','migration'),
('ENGG_TRANSMITTAL:1','ENGG_TRANSMITTAL',1,'[{"code":"DESIGN","role":"DESIGN","label":"Design Coordinator"}]',1,'2026-12-30','migration','2026-12-30','migration'),
('ENGG_RFI_ISSUE:1','ENGG_RFI_ISSUE',1,'[{"code":"DESIGN","role":"DESIGN","label":"Design Coordinator"}]',1,'2026-12-30','migration','2026-12-30','migration'),
('ENGG_RFI_CLOSE:1','ENGG_RFI_CLOSE',1,'[{"code":"CM","role":"CM","label":"Construction Manager"}]',1,'2026-12-30','migration','2026-12-30','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_signoff_chains(id,report_key,generated_by_role,approved_by_role,authorised_by_role,created_at,created_by,updated_at,updated_by) VALUES ('default-drawings','drawings','DOCCTRL','DESIGN','PM','2026-12-30','migration','2026-12-30','migration') ON CONFLICT DO NOTHING;
-- The menu, in the order of the work. A page that a later prompt builds shows
-- only when it is there (src/shared/enggPages.js). The old entry had no page.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/engg/home','Drawings',6,'Drawings dashboard','engg.home.view','files','ff.engg.p1802',1,11,'2026-12-30','2026-12-30','migration','migration'),
('/engg/drawings','Drawings',6,'Drawing register','engg.drawing.view','files','ff.engg.p1101',1,12,'2026-12-30','2026-12-30','migration','migration'),
('/engg/site','Drawings',6,'Current drawings for my site','engg.drawing.view','files','ff.engg.p1102',1,13,'2026-12-30','2026-12-30','migration','migration'),
('/engg/transmittals','Drawings',6,'Transmittals and copies','engg.transmittal.view','files','ff.engg.p1103',1,14,'2026-12-30','2026-12-30','migration','migration'),
('/engg/rfis','Drawings',6,'Technical queries (TQ)','engg.rfi.view','files','ff.engg.p1104',1,15,'2026-12-30','2026-12-30','migration','migration'),
('/engg/uses','Drawings',6,'Drawing use log','engg.use_log.view','files','ff.engg.p1804',1,16,'2026-12-30','2026-12-30','migration','migration'),
('/engg/approvals','Drawings',6,'Drawings approvals','engg.home.view','files','ff.engg.p1807',1,17,'2026-12-30','2026-12-30','migration','migration'),
('/engg/reports','Drawings',6,'Drawings reports','engg.report.view','files','ff.engg.p1808',1,18,'2026-12-30','2026-12-30','migration','migration'),
('/engg/settings','Drawings',6,'Drawings settings','engg.home.view','files','ff.engg.p1801',1,19,'2026-12-30','2026-12-30','migration','migration') ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET menu=0,updated_at='2026-12-30',updated_by='migration' WHERE id='/drawings';
