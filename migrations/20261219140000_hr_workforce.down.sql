DELETE FROM wf_definitions WHERE id='HR_WORK:1' AND NOT EXISTS (SELECT 1 FROM wf_instances WHERE definition_id='HR_WORK:1') AND NOT EXISTS (SELECT 1 FROM wf_activations WHERE definition_id='HR_WORK:1');
DROP TABLE IF EXISTS hr_work;
DROP TABLE IF EXISTS hr_attendance;
DROP TABLE IF EXISTS hr_people;
