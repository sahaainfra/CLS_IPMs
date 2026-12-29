-- BIM models: the register of models and their versions, the upload of a large
-- file in parts, the requirements sheet for the designer and the options.
INSERT INTO iam_roles(id,designation,scope,created_at,created_by,updated_at,updated_by) VALUES
('BIMCO','BIM Coordinator','standard','2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS bim_models (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 title TEXT NOT NULL,
 building TEXT NOT NULL,
 site_id TEXT REFERENCES proj_sites(id),
 discipline TEXT NOT NULL CHECK(discipline IN ('ARCH','STR','MEP','SITE','COMBINED')),
 author_id TEXT REFERENCES mdm_catalog(id),
 lod TEXT,
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','RETIRED')),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The parts of an open upload stand on the disk, below the file store. The parts
-- that are there say how far it is, so a broken upload goes on from them.
CREATE TABLE IF NOT EXISTS bim_uploads (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 model_id TEXT REFERENCES bim_models(id),
 name TEXT NOT NULL,
 size_bytes INTEGER NOT NULL CHECK(size_bytes>0),
 sha256 TEXT NOT NULL,
 part_bytes INTEGER NOT NULL CHECK(part_bytes>0),
 part_count INTEGER NOT NULL CHECK(part_count>0),
 state TEXT NOT NULL DEFAULT 'OPEN' CHECK(state IN ('OPEN','STORED','USED','DROPPED')),
 file_id TEXT REFERENCES core_files(id),
 schema_name TEXT,
 software TEXT,
 CHECK(state NOT IN ('STORED','USED') OR file_id IS NOT NULL),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- sent=1: the version waits in the approval. The state stays what the check of
-- the file said until the approval ends.
CREATE TABLE IF NOT EXISTS bim_model_versions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 model_id TEXT NOT NULL REFERENCES bim_models(id),
 version_no INTEGER NOT NULL CHECK(version_no>0),
 file_id TEXT NOT NULL REFERENCES core_files(id),
 file_name TEXT NOT NULL,
 file_hash TEXT NOT NULL,
 size_bytes INTEGER NOT NULL CHECK(size_bytes>0),
 schema_name TEXT NOT NULL,
 software TEXT,
 note TEXT,
 state TEXT NOT NULL DEFAULT 'UPLOADED' CHECK(state IN ('UPLOADED','CONVERTING','CHECK','READY','FAILED','RELEASED','SUPERSEDED')),
 state_reason TEXT,
 sent INTEGER NOT NULL DEFAULT 0 CHECK(sent IN (0,1)),
 sent_back TEXT,
 released_at TEXT,
 released_by TEXT REFERENCES iam_users(id),
 superseded_at TEXT,
 superseded_by_id TEXT REFERENCES bim_model_versions(id),
 UNIQUE(model_id,version_no),
 CHECK((released_at IS NOT NULL)=(state IN ('RELEASED','SUPERSEDED'))),
 CHECK(sent=0 OR state IN ('CHECK','READY')),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The drawing revisions that a version was drawn from.
CREATE TABLE IF NOT EXISTS bim_version_drawings (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 version_id TEXT NOT NULL REFERENCES bim_model_versions(id),
 revision_id TEXT NOT NULL REFERENCES engg_drawing_revisions(id),
 UNIQUE(version_id,revision_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- own_words=0: the line keeps the standard words, so it stays translated.
-- checked_version_id is set when the reading of a file marks the line.
CREATE TABLE IF NOT EXISTS bim_requirements (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL,
 position INTEGER NOT NULL CHECK(position>0),
 words TEXT NOT NULL,
 own_words INTEGER NOT NULL DEFAULT 0 CHECK(own_words IN (0,1)),
 clause TEXT,
 page TEXT,
 state TEXT NOT NULL DEFAULT 'OPEN' CHECK(state IN ('OPEN','DONE','NOT_DONE','NOT_NEEDED')),
 note TEXT,
 checked_version_id TEXT REFERENCES bim_model_versions(id),
 checked_at TEXT,
 checked_by TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS bim_options (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 key TEXT NOT NULL,
 value TEXT NOT NULL,
 reason TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS bim_models_scope_idx ON bim_models(company_id,project_id);
CREATE INDEX IF NOT EXISTS bim_models_project_id_idx ON bim_models(project_id);
CREATE INDEX IF NOT EXISTS bim_models_site_id_idx ON bim_models(site_id);
CREATE INDEX IF NOT EXISTS bim_models_author_id_idx ON bim_models(author_id);
CREATE INDEX IF NOT EXISTS bim_uploads_scope_idx ON bim_uploads(company_id,project_id);
CREATE INDEX IF NOT EXISTS bim_uploads_project_id_idx ON bim_uploads(project_id);
CREATE INDEX IF NOT EXISTS bim_uploads_model_id_idx ON bim_uploads(model_id);
CREATE INDEX IF NOT EXISTS bim_uploads_file_id_idx ON bim_uploads(file_id);
CREATE INDEX IF NOT EXISTS bim_model_versions_scope_idx ON bim_model_versions(company_id,project_id);
CREATE INDEX IF NOT EXISTS bim_model_versions_project_id_idx ON bim_model_versions(project_id);
CREATE INDEX IF NOT EXISTS bim_model_versions_model_id_idx ON bim_model_versions(model_id);
CREATE INDEX IF NOT EXISTS bim_model_versions_file_id_idx ON bim_model_versions(file_id);
CREATE INDEX IF NOT EXISTS bim_model_versions_released_by_idx ON bim_model_versions(released_by);
CREATE INDEX IF NOT EXISTS bim_model_versions_superseded_by_id_idx ON bim_model_versions(superseded_by_id);
CREATE INDEX IF NOT EXISTS bim_version_drawings_scope_idx ON bim_version_drawings(company_id,project_id);
CREATE INDEX IF NOT EXISTS bim_version_drawings_project_id_idx ON bim_version_drawings(project_id);
CREATE INDEX IF NOT EXISTS bim_version_drawings_version_id_idx ON bim_version_drawings(version_id);
CREATE INDEX IF NOT EXISTS bim_version_drawings_revision_id_idx ON bim_version_drawings(revision_id);
CREATE INDEX IF NOT EXISTS bim_requirements_scope_idx ON bim_requirements(company_id,project_id);
CREATE INDEX IF NOT EXISTS bim_requirements_project_id_idx ON bim_requirements(project_id);
CREATE INDEX IF NOT EXISTS bim_requirements_checked_version_id_idx ON bim_requirements(checked_version_id);
CREATE INDEX IF NOT EXISTS bim_options_scope_idx ON bim_options(company_id,project_id);
CREATE INDEX IF NOT EXISTS bim_options_project_id_idx ON bim_options(project_id);
CREATE UNIQUE INDEX IF NOT EXISTS bim_models_title_key ON bim_models(company_id,project_id,title COLLATE NOCASE) WHERE deleted_at IS NULL;
-- One released version for each model, whatever two approvals do at one time.
CREATE UNIQUE INDEX IF NOT EXISTS bim_model_versions_released_key ON bim_model_versions(model_id) WHERE state='RELEASED' AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS bim_requirements_code_key ON bim_requirements(company_id,project_id,code) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS bim_options_key_key ON bim_options(company_id,key,coalesce(project_id,'')) WHERE deleted_at IS NULL;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.bim.p3101:default:*','ff.bim.p3101','default','*',0,'20261231462000_bim_models','2026-12-31','migration','2026-12-31','migration'),
('ff.bim.p3101:environment:development','ff.bim.p3101','environment','development',1,'20261231462000_bim_models','2026-12-31','migration','2026-12-31','migration'),
('ff.bim.p3101:environment:test','ff.bim.p3101','environment','test',1,'20261231462000_bim_models','2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
-- The Planning Engineer or the BIM Coordinator sends a version, the Project
-- Manager releases it. Provisional until the approval matrix of Step 24.
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('BIM_MODEL_RELEASE:1','BIM_MODEL_RELEASE',1,'[{"code":"PM","role":"PM","label":"Project Manager"}]',1,'2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/bim/models','BIM',6,'BIM models','bim.model.view','folder','ff.bim.p3101',1,30,'2026-12-31','2026-12-31','migration','migration'),
('/bim/settings','BIM',6,'BIM settings','bim.settings','settings','ff.bim.p3101',1,31,'2026-12-31','2026-12-31','migration','migration') ON CONFLICT DO NOTHING;
