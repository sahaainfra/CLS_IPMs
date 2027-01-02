-- ERP-147. The items of the client's BOQ as they are billed. What the paper book of the
-- contract knew before the ERP stands beside the forecast of ERP-137: the rate, what was
-- billed and what was certified. An item of the BOQ has the part of the contract here,
-- when the schedule does not say it.
ALTER TABLE bill_qty_forecasts ADD COLUMN part_id TEXT REFERENCES proj_payment_parts(id);
ALTER TABLE bill_qty_forecasts ADD COLUMN rate_paise INTEGER CHECK(rate_paise>0);
ALTER TABLE bill_qty_forecasts ADD COLUMN billed_milli INTEGER NOT NULL DEFAULT 0 CHECK(billed_milli>=0);
ALTER TABLE bill_qty_forecasts ADD COLUMN certified_milli INTEGER NOT NULL DEFAULT 0 CHECK(certified_milli>=0);
ALTER TABLE bill_qty_forecasts ADD COLUMN wbs_code TEXT;
CREATE INDEX IF NOT EXISTS bill_qty_forecasts_part_id_idx ON bill_qty_forecasts(part_id);
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/bill/boq','Client billing',10,'BOQ billing','bill.home.view','erp.group.commercial','ff.bill.p2227',1,34,'2027-01-05','2027-01-05','migration','migration') ON CONFLICT DO NOTHING;
