-- Preserve snapshots and financial history.
DELETE FROM core_feature_flags WHERE origin='20261223120000_budget_workbench';
DELETE FROM ui_navigation_entries WHERE id IN ('/bud/budget','/bud/changes','/bud/compare','/bud/ledger','/bud/check-settings','/bud/dept-budgets','/bud/dept-budget','/bud/dept-report','/bud/alloc') AND company_id IS NULL;
UPDATE ui_navigation_entries SET label='Budget change',permission='bud.change.create',flag='ff.bud.p1201',menu=0 WHERE id='/bud/change' AND company_id IS NULL;
UPDATE ui_navigation_entries SET label='Budgets',menu=0 WHERE id='/bud/budgets' AND company_id IS NULL;
UPDATE ui_navigation_entries SET label='Make budget from baseline',menu=0 WHERE id='/bud/generate' AND company_id IS NULL;
