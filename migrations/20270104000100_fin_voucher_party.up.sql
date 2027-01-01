-- A manual voucher that gives a line of a control account its party (ERP-161 and 162). Its two lines stand on the
-- same account, so the register of the module and the account stay equal.
ALTER TABLE fin_vouchers ADD COLUMN places_line_id TEXT REFERENCES fin_journal_lines(id);
ALTER TABLE fin_vouchers ADD COLUMN party_code TEXT;
CREATE INDEX IF NOT EXISTS fin_vouchers_places_line_id_idx ON fin_vouchers(places_line_id);
-- One voucher in force for a line.
CREATE UNIQUE INDEX IF NOT EXISTS fin_vouchers_places_once ON fin_vouchers(places_line_id) WHERE places_line_id IS NOT NULL AND deleted_at IS NULL AND state NOT IN ('REJECTED','WITHDRAWN');
