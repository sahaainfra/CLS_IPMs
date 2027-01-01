DELETE FROM wf_definitions WHERE id='SITE_WORK_ITEM:1' AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_instances i WHERE i.definition_id=wf_definitions.id);
UPDATE wf_definitions SET active=0 WHERE id='SITE_WORK_ITEM:1';
