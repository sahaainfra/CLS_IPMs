-- Keep line mappings and audited records for a later upgrade.
DELETE FROM ui_navigation_entries WHERE id IN ('/proj/version','/proj/boq-import','/proj/boq-mapping','/proj/boq-reports','/proj/team','/proj/stakeholders','/proj/meetings','/proj/meeting','/proj/action-tracker','/proj/risks','/proj/risk');
DELETE FROM core_feature_flags WHERE origin='20261222073200_proj_coordination';
