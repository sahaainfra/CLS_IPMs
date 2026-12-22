-- Preserve historical signatures, definitions and budget transactions.
DELETE FROM ui_navigation_entries WHERE id IN ('/proj/reports','/bud/home','/bud/budgets','/bud/change','/bud/generate');
DELETE FROM core_feature_flags WHERE origin='20261222162500_project_reports_budget';
DELETE FROM core_signoff_chains WHERE id IN ('default-project','default-projmoney');
UPDATE ui_navigation_entries SET menu=1,permission='bud.budget.create',flag='ff.ui.p0307'
 WHERE id='/budgets' AND flag='ff.bud.p1201' AND permission='bud.budget.view' AND company_id IS NULL;
