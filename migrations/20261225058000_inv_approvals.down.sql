DELETE FROM qa_formats WHERE id='CLS/STR/F-06:0';
DELETE FROM ui_navigation_entries WHERE id IN ('/inv/my-day','/inv/approvals','/inv/approval-rules');
DELETE FROM core_feature_flags WHERE flag='ff.inv.p1609' AND origin='20261225058000_inv_approvals';
ALTER TABLE core_audit DROP COLUMN channel;
