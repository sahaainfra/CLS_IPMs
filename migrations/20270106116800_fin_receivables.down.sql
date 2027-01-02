DELETE FROM ui_navigation_entries WHERE id='/finance/client-receivables' AND created_by='migration';
DROP INDEX IF EXISTS bill_receipts_bank_account_id_idx;
ALTER TABLE bill_receipts DROP COLUMN heads_json;
ALTER TABLE bill_receipts DROP COLUMN bank_account_id;
