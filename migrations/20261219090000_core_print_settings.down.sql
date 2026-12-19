DELETE FROM wf_definitions WHERE id='CORE_SIGNOFF:1' AND created_by='migration'
 AND NOT EXISTS (SELECT 1 FROM wf_instances WHERE definition_id='CORE_SIGNOFF:1')
 AND NOT EXISTS (SELECT 1 FROM wf_activations WHERE definition_id='CORE_SIGNOFF:1');
DROP TABLE IF EXISTS core_signoff_versions;
DROP TABLE IF EXISTS core_print_settings;
