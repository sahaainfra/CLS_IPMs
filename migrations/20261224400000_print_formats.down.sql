DELETE FROM wf_definitions WHERE id='CORE_FORMAT_PROCMGR:1' AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_instances WHERE definition_id='CORE_FORMAT_PROCMGR:1') AND NOT EXISTS (SELECT 1 FROM wf_activations WHERE definition_id='CORE_FORMAT_PROCMGR:1');
DELETE FROM wf_definitions WHERE id='CORE_FORMAT_COMMGR:1' AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_instances WHERE definition_id='CORE_FORMAT_COMMGR:1') AND NOT EXISTS (SELECT 1 FROM wf_activations WHERE definition_id='CORE_FORMAT_COMMGR:1');
DELETE FROM wf_definitions WHERE id='CORE_FORMAT_ACCMGR:1' AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_instances WHERE definition_id='CORE_FORMAT_ACCMGR:1') AND NOT EXISTS (SELECT 1 FROM wf_activations WHERE definition_id='CORE_FORMAT_ACCMGR:1');
DELETE FROM wf_definitions WHERE id='CORE_FORMAT_HRMGR:1' AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_instances WHERE definition_id='CORE_FORMAT_HRMGR:1') AND NOT EXISTS (SELECT 1 FROM wf_activations WHERE definition_id='CORE_FORMAT_HRMGR:1');
DELETE FROM core_feature_flags WHERE origin='20261224400000_print_formats';
ALTER TABLE core_print_settings DROP COLUMN layout_json;
DROP TABLE IF EXISTS core_paper_issues;
DROP TABLE IF EXISTS qa_formats;
