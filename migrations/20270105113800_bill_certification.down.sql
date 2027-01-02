DELETE FROM ui_navigation_entries WHERE id IN ('/bill/certifications','/bill/certification-new','/bill/receipts') AND created_by='migration';
DROP TABLE IF EXISTS bill_reminders;
DROP TABLE IF EXISTS bill_short_reasons;
DROP TABLE IF EXISTS bill_disputes;
ALTER TABLE bill_certifications DROP COLUMN big_difference;
ALTER TABLE bill_certifications DROP COLUMN deduction_differences_json;
DROP INDEX IF EXISTS bill_client_bill_items_carried_id_idx;
ALTER TABLE bill_client_bill_items DROP COLUMN carried_id;
DROP TABLE IF EXISTS bill_carried_lines;
