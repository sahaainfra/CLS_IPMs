ALTER TABLE iam_users ADD COLUMN language_chosen_at TEXT;
ALTER TABLE core_company_profile ADD COLUMN default_language TEXT NOT NULL DEFAULT 'en' CHECK(default_language IN ('en','te','hi'));
ALTER TABLE core_company_profile ADD COLUMN words_ask_at_first_sign_in INTEGER NOT NULL DEFAULT 0 CHECK(words_ask_at_first_sign_in IN (0,1));
ALTER TABLE core_company_profile ADD COLUMN print_language_choice INTEGER NOT NULL DEFAULT 1 CHECK(print_language_choice IN (0,1));
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES ('ff.core.words1:default:*','ff.core.words1','default','*',0,'20261226100500_words','2026-12-26','migration','2026-12-26','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES ('ff.core.words1:environment:development','ff.core.words1','environment','development',1,'20261226100500_words','2026-12-26','migration','2026-12-26','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES ('ff.core.words1:environment:test','ff.core.words1','environment','test',1,'20261226100500_words','2026-12-26','migration','2026-12-26','migration') ON CONFLICT DO NOTHING;
