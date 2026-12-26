DELETE FROM core_feature_flags WHERE flag='ff.core.words1' AND origin='20261226100500_words';
ALTER TABLE core_company_profile DROP COLUMN print_language_choice;
ALTER TABLE core_company_profile DROP COLUMN words_ask_at_first_sign_in;
ALTER TABLE core_company_profile DROP COLUMN default_language;
ALTER TABLE iam_users DROP COLUMN language_chosen_at;
