DELETE FROM ui_navigation_entries WHERE id IN ('/payroll/reports','/payroll/costs') AND created_by='migration';
DELETE FROM core_feature_flags WHERE origin='pay_reports';

DROP TABLE IF EXISTS pay_lines;
DROP TABLE IF EXISTS pay_runs;
