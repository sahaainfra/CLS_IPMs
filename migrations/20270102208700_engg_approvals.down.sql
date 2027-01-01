UPDATE ui_navigation_entries SET permission='engg.home.view' WHERE id='/engg/approvals';
UPDATE wf_definitions SET active=0 WHERE id IN ('ENGG_DRAWING_IFC:2','ENGG_TRANSMITTAL:2','ENGG_WITHDRAWAL:1');
UPDATE wf_definitions SET active=1 WHERE id IN ('ENGG_DRAWING_IFC:1','ENGG_TRANSMITTAL:1') AND NOT EXISTS (SELECT 1 FROM wf_definitions d WHERE d.chain=wf_definitions.chain AND d.active=1);
DELETE FROM wf_definitions WHERE id IN ('ENGG_DRAWING_IFC:2','ENGG_TRANSMITTAL:2','ENGG_WITHDRAWAL:1') AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_instances i WHERE i.definition_id=wf_definitions.id) AND NOT EXISTS (SELECT 1 FROM wf_activations a WHERE a.definition_id=wf_definitions.id);
DROP TABLE IF EXISTS engg_file_opens;
DROP TABLE IF EXISTS engg_withdrawals;
