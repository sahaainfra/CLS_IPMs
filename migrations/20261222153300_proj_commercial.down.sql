-- Preserve signed terms, schedules and monetary records on rollback.
UPDATE ui_navigation_entries SET menu=0 WHERE id='/proj/money';
DELETE FROM core_feature_flags WHERE origin='20261222153300_proj_commercial';
UPDATE ui_navigation_entries SET permission='proj.version.view' WHERE id='/proj/boq-import';
DELETE FROM ui_navigation_entries WHERE id IN ('/finance/receivables','/finance/payments','/finance/project-pl','/bill/advances','/bill/retention') AND created_by='migration' AND created_at='2026-12-22';
