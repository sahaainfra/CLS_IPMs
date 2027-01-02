UPDATE ui_navigation_entries SET permission='qa.portal.view' WHERE id='/qa/approvals' AND created_by='migration';
DELETE FROM ui_record_comments WHERE entity_type='qa_inspection_requests' AND id IN (SELECT id FROM qa_request_comments);
DELETE FROM ui_record_comments WHERE entity_type='qa_ncrs' AND id IN (SELECT id FROM qa_ncr_comments);
ALTER TABLE ui_record_comments DROP COLUMN made_at;
ALTER TABLE ui_record_comments DROP COLUMN entered_offline;
DELETE FROM wf_definitions WHERE id='QA_POINT_WAIVER:1' AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_instances i WHERE i.definition_id=wf_definitions.id);
DROP TABLE IF EXISTS qa_waivers;
