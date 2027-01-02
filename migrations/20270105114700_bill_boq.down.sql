DELETE FROM ui_navigation_entries WHERE id='/bill/boq';
DROP INDEX IF EXISTS bill_qty_forecasts_part_id_idx;
ALTER TABLE bill_qty_forecasts DROP COLUMN wbs_code;
ALTER TABLE bill_qty_forecasts DROP COLUMN certified_milli;
ALTER TABLE bill_qty_forecasts DROP COLUMN billed_milli;
ALTER TABLE bill_qty_forecasts DROP COLUMN rate_paise;
ALTER TABLE bill_qty_forecasts DROP COLUMN part_id;
