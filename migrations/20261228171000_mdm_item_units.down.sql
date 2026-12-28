-- The stock units and shelf lives that were filled in stay: they are the item's
-- own approved values.
ALTER TABLE inv_grn_order_links DROP COLUMN linked_order_milli;
ALTER TABLE inv_grn_order_links DROP COLUMN order_unit;
ALTER TABLE inv_grn_lines DROP COLUMN order_rate_paise;
ALTER TABLE inv_grn_lines DROP COLUMN order_short_milli;
ALTER TABLE inv_grn_lines DROP COLUMN order_rejected_milli;
ALTER TABLE inv_grn_lines DROP COLUMN order_accepted_milli;
ALTER TABLE inv_grn_lines DROP COLUMN order_delivered_milli;
ALTER TABLE inv_grn_lines DROP COLUMN order_factor_micro;
ALTER TABLE inv_grn_lines DROP COLUMN order_unit;
DROP TABLE IF EXISTS mdm_item_units;
