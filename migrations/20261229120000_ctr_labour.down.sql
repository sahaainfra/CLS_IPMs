DELETE FROM ui_navigation_entries WHERE id IN ('/ctr/sub-labour','/ctr/sub-compliance');
DELETE FROM wf_definitions WHERE id='CTR_PAY_WAIVER:1' AND NOT EXISTS(SELECT 1 FROM wf_instances WHERE definition_id='CTR_PAY_WAIVER:1');
DROP TABLE IF EXISTS ctr_pay_waivers;
DROP TABLE IF EXISTS ctr_compliance;
DROP TABLE IF EXISTS ctr_labour_days;
DROP TABLE IF EXISTS ctr_labour_commitments;
