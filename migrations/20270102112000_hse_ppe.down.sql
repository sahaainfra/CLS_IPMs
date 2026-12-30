UPDATE ui_navigation_entries SET label='PPE' WHERE id='/hse/ppe-register' AND label='PPE register';
DELETE FROM ui_navigation_entries WHERE id='/hse/ppe-issue' AND created_by='migration';
ALTER TABLE inv_issue_slips DROP COLUMN purpose;
DROP TABLE IF EXISTS hse_ppe_recoveries;
DROP TABLE IF EXISTS hse_ppe_issues;
DROP TABLE IF EXISTS hse_ppe_kits;
DROP TABLE IF EXISTS hse_ppe_items;
