UPDATE ui_navigation_entries SET permission='admin.super.view' WHERE id='/admin/backups';
DELETE FROM core_feature_flags WHERE flag='ff.ops.project_backup' AND origin='20261224160000_project_backup';
DELETE FROM wf_definitions WHERE id IN ('OPS_PROJECT_POLICY:1','OPS_PROJECT_DOWNLOAD:1') AND id NOT IN (SELECT definition_id FROM wf_instances);
ALTER TABLE ops_restore_requests DROP COLUMN expires_at;
ALTER TABLE ops_restore_requests DROP COLUMN copy_kind;
DROP TABLE ops_project_backup_schedules;
DROP TABLE ops_project_backups;
