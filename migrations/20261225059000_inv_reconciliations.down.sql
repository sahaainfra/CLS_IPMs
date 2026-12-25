DELETE FROM qa_formats WHERE id='CLS/STR/F-07:0';
DELETE FROM core_photo_purposes WHERE id='PHYSICAL_STOCK' AND created_by='migration'
 AND NOT EXISTS(SELECT 1 FROM core_file_meta m WHERE m.purpose='PHYSICAL_STOCK');
DELETE FROM ui_navigation_entries WHERE id IN ('/inv/reports','/inv/reconciliations');
DELETE FROM core_feature_flags WHERE flag='ff.inv.p1610' AND origin='20261225059000_inv_reconciliations';
DROP TABLE IF EXISTS inv_reconciliation_lines;
DROP TABLE IF EXISTS inv_reconciliations;
