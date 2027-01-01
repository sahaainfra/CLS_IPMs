DELETE FROM ui_navigation_entries WHERE id IN ('/bill/client-bill-new','/bill/bills');
DELETE FROM wf_definitions WHERE id='BILL_CHECKLIST:1';
DROP INDEX IF EXISTS bill_checklist_changes_open_key;
ALTER TABLE bill_checklist_changes DROP COLUMN sent_back;
ALTER TABLE bill_checklist_changes DROP COLUMN owner_role;
ALTER TABLE bill_gate_log DROP COLUMN line_key;
ALTER TABLE bill_client_bill_items DROP COLUMN gates_json;
ALTER TABLE bill_bills DROP COLUMN superseded_reason;
DROP TABLE IF EXISTS bill_papers;
