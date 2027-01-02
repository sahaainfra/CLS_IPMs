DELETE FROM ui_navigation_entries WHERE id='/finance/gst' AND created_by='migration';
DELETE FROM wf_definitions WHERE id='FIN_GST_ITC:1' AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_instances i WHERE i.definition_id=wf_definitions.id);
UPDATE wf_definitions SET active=0 WHERE id='FIN_GST_ITC:1';
DROP INDEX IF EXISTS fin_journal_lines_gstin;
DROP TABLE IF EXISTS fin_gst_self_invoices;
DROP TABLE IF EXISTS fin_gst_challans;
DROP TABLE IF EXISTS fin_gst_months;
DROP TABLE IF EXISTS fin_gst_moves;
DROP TABLE IF EXISTS fin_gst_rules;
