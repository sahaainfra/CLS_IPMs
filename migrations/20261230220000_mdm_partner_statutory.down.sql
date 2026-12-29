DELETE FROM ui_navigation_entries WHERE id IN ('/admin/partners/statutory','/admin/partners/changes','/admin/partners/settings');
DELETE FROM wf_definitions WHERE id='MDM_PARTNER_CHANGE:1' AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_instances WHERE definition_id='MDM_PARTNER_CHANGE:1');
DROP TABLE IF EXISTS mdm_partner_banks;
DROP TABLE IF EXISTS mdm_partner_changes;
DROP TABLE IF EXISTS mdm_partner_groups;
DROP TABLE IF EXISTS mdm_partner_ids;
