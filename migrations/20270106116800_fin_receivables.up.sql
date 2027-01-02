-- ERP-168. Receivables of Accounts. The receipt of a client stays one row of Client billing;
-- the entry of Accounts adds the bank account that got the money, and the advice beside the
-- certificate, head by head.
ALTER TABLE bill_receipts ADD COLUMN bank_account_id TEXT REFERENCES fin_bank_accounts(id);
ALTER TABLE bill_receipts ADD COLUMN heads_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(heads_json));
CREATE INDEX IF NOT EXISTS bill_receipts_bank_account_id_idx ON bill_receipts(bank_account_id);
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/finance/client-receivables','Accounts',11,'Receivables','fin.ar.view','folder','ff.fin.p2327',1,17,'2027-01-06','2027-01-06','migration','migration') ON CONFLICT DO NOTHING;
