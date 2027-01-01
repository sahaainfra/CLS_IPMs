DELETE FROM ui_navigation_entries WHERE id='/finance/budget-actual' AND created_by='migration';
DELETE FROM wf_definitions WHERE id='FIN_BUDGET_RELEASE:1' AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_instances i WHERE i.definition_id=wf_definitions.id);
DROP TABLE IF EXISTS fin_budget_releases;
DROP TABLE IF EXISTS fin_budget_alerts;
DROP TABLE IF EXISTS fin_spreads;
DROP TABLE IF EXISTS fin_accruals;
DROP TABLE IF EXISTS fin_accrual_runs;
