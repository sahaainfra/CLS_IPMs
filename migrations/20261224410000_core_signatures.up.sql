-- Each person's own signature. The picture is in the private file store and no route returns it whole.
CREATE TABLE IF NOT EXISTS sig_profiles (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 user_id TEXT NOT NULL REFERENCES iam_users(id), profile_no INTEGER NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('DRAWN','UPLOADED')), image_id TEXT NOT NULL, sha256 TEXT NOT NULL,
 consent TEXT NOT NULL, consented_at TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','REMOVED')), removed_reason TEXT
);
CREATE INDEX IF NOT EXISTS sig_profiles_company_id_idx ON sig_profiles(company_id);
CREATE UNIQUE INDEX IF NOT EXISTS sig_profiles_active_idx ON sig_profiles(user_id) WHERE state='ACTIVE' AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS sig_profiles_no_idx ON sig_profiles(user_id,profile_no);
-- One row for each approval that placed a signature, with its own frozen copy of the picture.
CREATE TABLE IF NOT EXISTS sig_signatures (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 instance_id TEXT NOT NULL REFERENCES wf_instances(id), doc_type TEXT NOT NULL, doc_id TEXT NOT NULL, doc_no TEXT NOT NULL,
 doc_revision INTEGER NOT NULL DEFAULT 0, cycle INTEGER NOT NULL, seq INTEGER NOT NULL, box TEXT NOT NULL,
 user_id TEXT NOT NULL REFERENCES iam_users(id), person_name TEXT NOT NULL, designation TEXT, for_name TEXT,
 signed_at TEXT NOT NULL, profile_id TEXT NOT NULL REFERENCES sig_profiles(id), profile_no INTEGER NOT NULL,
 image_id TEXT NOT NULL, image_sha256 TEXT NOT NULL, content_sha256 TEXT NOT NULL, check_code TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'PLACED' CHECK(state IN ('PLACED','REMOVED')), removed_reason TEXT
);
CREATE INDEX IF NOT EXISTS sig_signatures_company_id_idx ON sig_signatures(company_id,doc_type,doc_id);
CREATE INDEX IF NOT EXISTS sig_signatures_instance_id_idx ON sig_signatures(instance_id);
CREATE INDEX IF NOT EXISTS sig_signatures_user_id_idx ON sig_signatures(user_id);
CREATE INDEX IF NOT EXISTS sig_signatures_profile_id_idx ON sig_signatures(profile_id);
CREATE INDEX IF NOT EXISTS sig_signatures_check_code_idx ON sig_signatures(check_code);
CREATE UNIQUE INDEX IF NOT EXISTS sig_signatures_step_idx ON sig_signatures(instance_id,cycle,seq) WHERE state='PLACED' AND deleted_at IS NULL;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.core.signatures:default:*','ff.core.signatures','default','*',0,'20261224410000_core_signatures','2026-12-25','migration','2026-12-25','migration'),
('ff.core.signatures:environment:development','ff.core.signatures','environment','development',1,'20261224410000_core_signatures','2026-12-25','migration','2026-12-25','migration'),
('ff.core.signatures:environment:test','ff.core.signatures','environment','test',1,'20261224410000_core_signatures','2026-12-25','migration','2026-12-25','migration')
ON CONFLICT DO NOTHING;
