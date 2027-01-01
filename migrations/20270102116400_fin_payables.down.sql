DELETE FROM ui_navigation_entries WHERE id='/finance/payables' AND created_by='migration';
DELETE FROM wf_definitions WHERE id IN ('FIN_AP_BILL:1','FIN_AP_DIRECT:1') AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_instances i WHERE i.definition_id=wf_definitions.id);
DROP TABLE IF EXISTS fin_ap_tds;
DROP TABLE IF EXISTS fin_ap_debit_notes;
DROP TABLE IF EXISTS fin_ap_bill_lines;
DROP TABLE IF EXISTS fin_ap_bills;
