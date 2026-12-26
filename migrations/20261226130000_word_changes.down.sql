DELETE FROM core_feature_flags WHERE origin='20261226130000_word_changes';
DELETE FROM wf_definitions WHERE id='WORD_CHANGE:1';
DROP TABLE IF EXISTS core_word_options;
DROP TABLE IF EXISTS core_word_editors;
DROP TABLE IF EXISTS core_word_reviews;
DROP TABLE IF EXISTS core_word_changes;
