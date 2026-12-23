-- Preserve checks, alerts, cost history, signatures and versioned definitions.
DELETE FROM ui_navigation_entries WHERE id='/bud/reports' AND created_by='migration';
DELETE FROM core_feature_flags WHERE origin='20261223140000_budget_control' AND updated_by='migration';
