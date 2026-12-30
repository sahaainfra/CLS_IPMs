DELETE FROM ui_navigation_entries WHERE id IN ('/finance/cost-centres','/finance/profit-centres','/finance/overheads');
DELETE FROM wf_definitions WHERE id IN ('BUD_POLICY:3','FIN_CENTRE_TRANSFER:1') AND NOT EXISTS(SELECT 1 FROM wf_instances w WHERE w.definition_id=wf_definitions.id);
UPDATE wf_definitions SET active=0 WHERE id IN ('BUD_POLICY:3','FIN_CENTRE_TRANSFER:1');
UPDATE wf_definitions SET active=1 WHERE id='BUD_POLICY:2';
DROP INDEX IF EXISTS fin_journal_lines_centre;
DROP TABLE IF EXISTS fin_centre_transfers;
DROP TABLE IF EXISTS fin_machine_charges;
