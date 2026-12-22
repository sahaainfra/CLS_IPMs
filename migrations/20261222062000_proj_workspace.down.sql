-- Retain all project records and workflow evidence on rollback.
UPDATE ui_navigation_entries SET id='/projects',label='Projects',flag='ff.ui.p0307' WHERE id='/proj/home';
DELETE FROM ui_navigation_entries WHERE flag='ff.proj.p1004';
DELETE FROM core_feature_flags WHERE origin='20261222062000_proj_workspace';
