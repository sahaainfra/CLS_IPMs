-- Design submittals (ERP-086). A stage keeps the revision it was recorded for,
-- so an earlier cycle still names its own revision after the designer sends a
-- new one, and the day it had to end.
ALTER TABLE engg_dsp_stages ADD COLUMN revision_id TEXT REFERENCES engg_drawing_revisions(id);
ALTER TABLE engg_dsp_stages ADD COLUMN due_on TEXT;
UPDATE engg_dsp_stages SET revision_id=(SELECT d.revision_id FROM engg_design_submittals d WHERE d.id=engg_dsp_stages.submittal_id);
CREATE INDEX IF NOT EXISTS engg_dsp_stages_revision_id_idx ON engg_dsp_stages(revision_id);
CREATE UNIQUE INDEX IF NOT EXISTS engg_design_submittals_revision_key ON engg_design_submittals(revision_id) WHERE deleted_at IS NULL AND revision_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS engg_design_submittals_stage_idx ON engg_design_submittals(company_id,project_id,stage,due_on);
-- The menu entry, after the technical queries. The server shows it where a
-- project follows its design submittals.
UPDATE ui_navigation_entries SET position=position+1,updated_at='2026-12-31',updated_by='migration' WHERE id IN ('/engg/uses','/engg/approvals','/engg/reports','/engg/settings');
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/engg/design-submittals','Drawings',6,'Design submittals (EPC)','engg.dsp.view','files','ff.engg.p1806',1,16,'2026-12-31','2026-12-31','migration','migration') ON CONFLICT DO NOTHING;
