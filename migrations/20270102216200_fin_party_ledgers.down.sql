DELETE FROM ui_navigation_entries WHERE id IN ('/finance/parties','/finance/parties/party','/finance/balance-confirmations') AND created_by='migration';
DROP INDEX IF EXISTS fin_journal_lines_employee;
DROP TRIGGER IF EXISTS fin_balance_confirmations_keep;
DROP TABLE IF EXISTS fin_balance_confirmations;
DROP TABLE IF EXISTS fin_subledger_checks;
