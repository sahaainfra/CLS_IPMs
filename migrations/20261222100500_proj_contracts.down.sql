-- Retain contract and approval records on rollback.
DELETE FROM ui_navigation_entries WHERE flag='ff.proj.field';
UPDATE ui_navigation_entries SET flag='ff.proj.p1004',permission='proj.project.view' WHERE id IN ('/proj/wizard','/proj/project');
DELETE FROM core_feature_flags WHERE origin='20261222100500_proj_contracts';
