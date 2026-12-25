DELETE FROM ui_navigation_entries WHERE flag='ff.ctr.p1703';
DELETE FROM wf_definitions WHERE id='CTR_SUB_CHANGE:1' AND NOT EXISTS(SELECT 1 FROM wf_instances WHERE definition_id='CTR_SUB_CHANGE:1');
DROP TABLE IF EXISTS ctr_subcontractor_requests;
