DELETE FROM ui_navigation_entries WHERE id='/payroll/register' AND created_by='migration';
DELETE FROM ui_navigation_entries WHERE id='/payroll/runs' AND created_by='migration';
DELETE FROM ui_navigation_entries WHERE id='/payroll/calendar' AND created_by='migration';
DELETE FROM ui_navigation_entries WHERE id='/payroll/statutory' AND created_by='migration';
DELETE FROM ui_navigation_entries WHERE id='/payroll/assignments' AND created_by='migration';
DELETE FROM ui_navigation_entries WHERE id='/payroll/components' AND created_by='migration';
DELETE FROM wf_definitions WHERE id='PAY_REVIEW:1' AND created_by='migration';
DROP TABLE IF EXISTS pay_documents;
