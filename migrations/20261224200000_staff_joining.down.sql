DELETE FROM wf_definitions WHERE id='HR_JOINING:1';
DROP TABLE IF EXISTS hr_staff_pay;
UPDATE core_number_series SET create_permission='hr.employee.create' WHERE series='EMP' AND create_permission='hr.joining.create';
UPDATE ui_navigation_entries SET permission='hr.employee.create' WHERE id='/hr/employees/new' AND permission='hr.joining.create';
