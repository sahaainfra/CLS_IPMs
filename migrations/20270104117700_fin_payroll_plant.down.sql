DELETE FROM ui_navigation_entries WHERE id='/finance/payroll-plant';
DROP TABLE IF EXISTS fin_payroll_shares;
DROP TABLE IF EXISTS fin_concrete_charges;
ALTER TABLE fin_machine_charges DROP COLUMN works_json;
ALTER TABLE plant_actions DROP COLUMN wbs_code;
ALTER TABLE plant_shift_details DROP COLUMN wbs_code;
