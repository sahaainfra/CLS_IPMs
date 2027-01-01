DELETE FROM ui_navigation_entries WHERE id='/bill/types';
UPDATE wf_definitions SET active=0 WHERE id='BILL_TYPE_CHANGE:1';
DELETE FROM wf_definitions WHERE id='BILL_TYPE_CHANGE:1' AND NOT EXISTS(SELECT 1 FROM wf_instances WHERE definition_id='BILL_TYPE_CHANGE:1');
DROP TABLE IF EXISTS bill_type_changes;
