DELETE FROM core_feature_flags WHERE origin='20261219050000_core_setup';
DELETE FROM wf_definitions WHERE id='CORE_SERIES:1' AND created_by='migration'
 AND NOT EXISTS (SELECT 1 FROM wf_instances WHERE definition_id='CORE_SERIES:1')
 AND NOT EXISTS (SELECT 1 FROM wf_activations WHERE definition_id='CORE_SERIES:1');
DROP TABLE IF EXISTS core_gst_items;
DROP TABLE IF EXISTS core_holidays;
DROP TABLE IF EXISTS core_project_series;
DROP TABLE IF EXISTS core_setup_records;
DROP TABLE IF EXISTS core_financial_years;
