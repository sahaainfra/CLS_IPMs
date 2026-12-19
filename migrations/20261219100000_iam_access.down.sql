DELETE FROM wf_definitions WHERE id='IAM_ACCESS:1' AND NOT EXISTS (SELECT 1 FROM wf_instances WHERE definition_id='IAM_ACCESS:1') AND NOT EXISTS (SELECT 1 FROM wf_activations WHERE definition_id='IAM_ACCESS:1');
DROP TABLE IF EXISTS iam_access_requests;
DROP TABLE IF EXISTS iam_project_accounts;
