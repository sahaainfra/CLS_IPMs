DELETE FROM wf_definitions WHERE id='SITE_WORK_ITEM:1' AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_instances i WHERE i.definition_id=wf_definitions.id);
UPDATE wf_definitions SET active=0 WHERE id='SITE_WORK_ITEM:1';
DELETE FROM core_photo_purposes WHERE code='VOICE_NOTE' AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM core_file_meta m WHERE m.purpose=core_photo_purposes.code) AND NOT EXISTS (SELECT 1 FROM core_capture_records c WHERE c.purpose=core_photo_purposes.code);
