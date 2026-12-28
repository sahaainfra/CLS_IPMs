-- ERP-072A: the other units of an item, and what Stores needs of items that
-- were approved before their request reached the item.
CREATE TABLE IF NOT EXISTS mdm_item_units (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 item_id TEXT NOT NULL REFERENCES mdm_items(id),
 unit TEXT NOT NULL,
 -- How many millionths of the item's stock unit are in one of this unit.
 factor_micro INTEGER NOT NULL CHECK(factor_micro>0),
 -- A factor that was replaced stays as history.
 replaced_on TEXT
);
CREATE INDEX IF NOT EXISTS mdm_item_units_company_id_idx ON mdm_item_units(company_id);
CREATE INDEX IF NOT EXISTS mdm_item_units_item_id_idx ON mdm_item_units(item_id);
-- An index and not a table constraint: ERP-381 gives a factor its dates.
CREATE UNIQUE INDEX IF NOT EXISTS mdm_item_units_item_unit_key ON mdm_item_units(company_id,item_id,unit) WHERE replaced_on IS NULL AND deleted_at IS NULL;
-- Items approved before this file. Only what is empty is filled, from their own
-- request. A second run finds nothing to fill.
UPDATE mdm_item_profiles SET stock_unit=unit WHERE stock_unit IS NULL AND id IN (
 SELECT x.item_id FROM mdm_item_specs x JOIN mdm_changes c ON c.id=x.id
 WHERE x.item_id IS NOT NULL AND c.state='APPROVED' AND c.deleted_at IS NULL AND json_extract(c.details,'$.stock')=1
 AND json_extract(c.details,'$.unit')=mdm_item_profiles.unit);
UPDATE mdm_item_profiles SET shelf_life_days=(
 SELECT CAST(json_extract(c.details,'$.shelfLife') AS INTEGER) FROM mdm_item_specs x JOIN mdm_changes c ON c.id=x.id
 WHERE x.item_id=mdm_item_profiles.id AND c.state='APPROVED' AND c.deleted_at IS NULL LIMIT 1)
WHERE shelf_life_days IS NULL AND id IN (
 SELECT x.item_id FROM mdm_item_specs x JOIN mdm_changes c ON c.id=x.id
 WHERE x.item_id IS NOT NULL AND c.state='APPROVED' AND c.deleted_at IS NULL AND CAST(json_extract(c.details,'$.shelfLife') AS INTEGER)>0);
INSERT INTO mdm_item_units(id,company_id,created_at,created_by,updated_at,updated_by,item_id,unit,factor_micro)
 SELECT 'units:'||x.item_id||':'||json_extract(j.value,'$.unit'),x.company_id,c.updated_at,'migration',c.updated_at,'migration',x.item_id,json_extract(j.value,'$.unit'),
 CAST(round(CAST(json_extract(j.value,'$.factor') AS NUMERIC)*1000000) AS INTEGER)
 FROM mdm_item_specs x JOIN mdm_changes c ON c.id=x.id JOIN mdm_item_profiles p ON p.id=x.item_id, json_each(c.details,'$.conversions') j
 WHERE x.item_id IS NOT NULL AND c.state='APPROVED' AND c.deleted_at IS NULL
 AND coalesce(p.stock_unit,p.unit)=json_extract(c.details,'$.unit') AND CAST(json_extract(j.value,'$.factor') AS NUMERIC)>0
 AND NOT EXISTS (SELECT 1 FROM mdm_item_units u WHERE u.company_id=x.company_id AND u.item_id=x.item_id AND u.unit=json_extract(j.value,'$.unit'));
-- A receipt against an order in another unit keeps both sides and its factor.
ALTER TABLE inv_grn_lines ADD COLUMN order_unit TEXT;
ALTER TABLE inv_grn_lines ADD COLUMN order_factor_micro INTEGER CHECK(order_factor_micro IS NULL OR order_factor_micro>0);
ALTER TABLE inv_grn_lines ADD COLUMN order_delivered_milli INTEGER CHECK(order_delivered_milli IS NULL OR order_delivered_milli>0);
ALTER TABLE inv_grn_lines ADD COLUMN order_accepted_milli INTEGER CHECK(order_accepted_milli IS NULL OR order_accepted_milli>=0);
ALTER TABLE inv_grn_lines ADD COLUMN order_rejected_milli INTEGER CHECK(order_rejected_milli IS NULL OR order_rejected_milli>=0);
ALTER TABLE inv_grn_lines ADD COLUMN order_short_milli INTEGER CHECK(order_short_milli IS NULL OR order_short_milli>=0);
ALTER TABLE inv_grn_lines ADD COLUMN order_rate_paise INTEGER CHECK(order_rate_paise IS NULL OR order_rate_paise>=0);
-- The part of an order that a receipt without an order took, in the order's unit.
ALTER TABLE inv_grn_order_links ADD COLUMN order_unit TEXT;
ALTER TABLE inv_grn_order_links ADD COLUMN linked_order_milli INTEGER CHECK(linked_order_milli IS NULL OR linked_order_milli>=0);
