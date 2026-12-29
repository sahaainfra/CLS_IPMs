DELETE FROM ui_navigation_entries WHERE id='/engg/design-submittals';
UPDATE ui_navigation_entries SET position=position-1 WHERE id IN ('/engg/uses','/engg/approvals','/engg/reports','/engg/settings');
DROP INDEX IF EXISTS engg_design_submittals_stage_idx;
DROP INDEX IF EXISTS engg_design_submittals_revision_key;
DROP INDEX IF EXISTS engg_dsp_stages_revision_id_idx;
ALTER TABLE engg_dsp_stages DROP COLUMN due_on;
ALTER TABLE engg_dsp_stages DROP COLUMN revision_id;
