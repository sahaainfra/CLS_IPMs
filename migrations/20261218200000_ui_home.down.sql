DELETE FROM core_feature_flags WHERE origin='20261218200000_ui_home';
DROP INDEX IF EXISTS ui_home_workflow;
DROP INDEX IF EXISTS ui_home_projects;
DROP INDEX IF EXISTS ui_home_files;
DROP TABLE IF EXISTS ui_work_items;
