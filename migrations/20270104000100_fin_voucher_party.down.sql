DROP INDEX IF EXISTS fin_vouchers_places_once;
DROP INDEX IF EXISTS fin_vouchers_places_line_id_idx;
ALTER TABLE fin_vouchers DROP COLUMN party_code;
ALTER TABLE fin_vouchers DROP COLUMN places_line_id;
