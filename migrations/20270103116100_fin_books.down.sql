DELETE FROM ui_navigation_entries WHERE id IN ('/finance/books','/finance/ledger','/finance/journals') AND created_by='migration';
DELETE FROM wf_definitions WHERE id='FIN_VOUCHER:1' AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_instances i WHERE i.definition_id=wf_definitions.id);
DROP TABLE IF EXISTS fin_voucher_lines;
DROP TABLE IF EXISTS fin_vouchers;
