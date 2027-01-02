DELETE FROM ui_navigation_entries WHERE id='/finance/guarantees';
DELETE FROM wf_definitions WHERE id='FIN_GUARANTEE_MONEY:1' AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_instances i WHERE i.doc_type='FIN_GUARANTEE_MONEY');
DROP TABLE IF EXISTS fin_guarantee_limits;
DROP TABLE IF EXISTS fin_guarantee_letters;
DROP TABLE IF EXISTS fin_guarantee_money;
DROP TABLE IF EXISTS fin_guarantees;
