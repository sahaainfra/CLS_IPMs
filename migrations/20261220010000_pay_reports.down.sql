UPDATE ui_navigation_entries SET permission='pay.payroll.create',flag='ff.ui.p0307' WHERE id='/payroll' AND flag='ff.pay.p2402';
DELETE FROM ui_navigation_entries WHERE id='/payroll/reports' AND created_by='migration';
DELETE FROM core_feature_flags WHERE origin='pay_reports';
DROP TABLE IF EXISTS hr_designation_history;
DROP TABLE IF EXISTS pay_lines;
DROP TABLE IF EXISTS pay_runs;
