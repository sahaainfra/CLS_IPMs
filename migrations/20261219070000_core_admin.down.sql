DELETE FROM wf_definitions WHERE id='CORE_SERIES_ADMIN:1' AND created_by='migration'
 AND NOT EXISTS (SELECT 1 FROM wf_instances WHERE definition_id='CORE_SERIES_ADMIN:1')
 AND NOT EXISTS (SELECT 1 FROM wf_activations WHERE definition_id='CORE_SERIES_ADMIN:1');
DROP TABLE IF EXISTS core_setup_requests;
DROP TABLE IF EXISTS core_company_profile;
