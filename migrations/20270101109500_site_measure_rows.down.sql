DROP TABLE IF EXISTS plan_quantity_progress;
DROP INDEX IF EXISTS site_daily_measures_day_idx;
DROP INDEX IF EXISTS site_daily_measures_entered_by_idx;
ALTER TABLE site_daily_measures DROP COLUMN entered_by;
ALTER TABLE site_daily_measures DROP COLUMN checks_json;
ALTER TABLE site_daily_measures DROP COLUMN elements_json;
ALTER TABLE site_daily_measures DROP COLUMN working_json;
