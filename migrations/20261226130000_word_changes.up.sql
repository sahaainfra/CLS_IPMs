CREATE TABLE IF NOT EXISTS core_word_changes (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 kind TEXT NOT NULL CHECK(kind IN ('term','text')), word_id TEXT NOT NULL,
 language TEXT NOT NULL CHECK(language IN ('te','hi')),
 old_text TEXT NOT NULL, new_text TEXT NOT NULL, old_short TEXT, new_short TEXT,
 reason TEXT, state TEXT NOT NULL CHECK(state IN ('Suggested','Waiting','Live','Not taken','Undone')),
 suggested_by TEXT NOT NULL, approved_by TEXT, live_from TEXT, undone_by TEXT,
 release_text TEXT NOT NULL, pulled_at TEXT, decision_reason TEXT, source_id TEXT, import_key TEXT,
 revision INTEGER, created_at TEXT NOT NULL, created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX IF NOT EXISTS word_pending ON core_word_changes(company_id,word_id,language)
 WHERE state='Waiting' AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS word_suggestions ON core_word_changes(company_id,word_id,language,suggested_by)
 WHERE state='Suggested' AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS word_revisions ON core_word_changes(company_id,revision);
CREATE UNIQUE INDEX IF NOT EXISTS word_imports ON core_word_changes(company_id,import_key);
CREATE INDEX IF NOT EXISTS word_history ON core_word_changes(company_id,word_id,language,updated_at);
CREATE TABLE IF NOT EXISTS core_word_reviews (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 word_id TEXT NOT NULL, language TEXT NOT NULL CHECK(language IN ('te','hi')),
 answer TEXT NOT NULL CHECK(answer IN ('Right','Choice')), reviewed_by TEXT NOT NULL,
 reviewed_at TEXT NOT NULL, text_seen TEXT NOT NULL, short_seen TEXT, import_key TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
 updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(company_id,import_key)
);
CREATE INDEX IF NOT EXISTS word_reviews ON core_word_reviews(company_id,word_id,language,reviewed_at);
CREATE TABLE IF NOT EXISTS core_word_editors (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 person TEXT NOT NULL REFERENCES iam_users(id), language TEXT NOT NULL CHECK(language IN ('te','hi')),
 authority TEXT NOT NULL CHECK(authority IN ('edit','approve')),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
 updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(company_id,language,authority)
);
CREATE INDEX IF NOT EXISTS word_people ON core_word_editors(person);
CREATE TABLE IF NOT EXISTS core_word_options (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL UNIQUE REFERENCES core_companies(id),
 words_second_person INTEGER NOT NULL DEFAULT 1 CHECK(words_second_person IN (0,1)),
 words_suggest INTEGER NOT NULL DEFAULT 1 CHECK(words_suggest IN (0,1)),
 words_new_word_note INTEGER NOT NULL DEFAULT 0 CHECK(words_new_word_note IN (0,1)),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
 updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1
);
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('WORD_CHANGE:1','WORD_CHANGE',1,'[{"code":"WORDS","role":"SYSADM,ITADMIN,ITADM,DIR","label":"Language approver"}]',1,'2026-12-26','migration','2026-12-26','migration')
ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES ('ff.core.words2:default:*','ff.core.words2','default','*',0,'20261226130000_word_changes','2026-12-26','migration','2026-12-26','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES ('ff.core.words2:environment:development','ff.core.words2','environment','development',1,'20261226130000_word_changes','2026-12-26','migration','2026-12-26','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES ('ff.core.words2:environment:test','ff.core.words2','environment','test',1,'20261226130000_word_changes','2026-12-26','migration','2026-12-26','migration') ON CONFLICT DO NOTHING;
