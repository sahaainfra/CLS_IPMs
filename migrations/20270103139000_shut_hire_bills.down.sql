DELETE FROM ui_navigation_entries WHERE id='/shut/hire' AND created_by='migration';
DELETE FROM wf_definitions WHERE id='SHUT_HIRE_BILL:1' AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_instances i WHERE i.definition_id=wf_definitions.id);
DROP TABLE IF EXISTS shut_hire_bill_lines;
DROP TABLE IF EXISTS shut_hire_bills;
