DELETE FROM ui_navigation_entries WHERE created_by='migration' AND id IN ('/payroll/statement-runs','/payroll/warnings','/payroll/my-statement','/payroll/wage-statement','/payroll/pf','/payroll/esi','/payroll/pt','/payroll/tds','/payroll/bank-transfer','/payroll/cash-pay','/payroll/no-bank','/payroll/attendance-vs-pay','/payroll/lop','/payroll/overtime');

DROP TABLE IF EXISTS pay_statement_details;
