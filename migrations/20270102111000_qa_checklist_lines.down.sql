DELETE FROM wf_definitions WHERE id='QA_CHECKLIST_CHANGE:1' AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_instances i WHERE i.definition_id=wf_definitions.id);
ALTER TABLE qa_pour_cards DROP COLUMN check_answers_json;
ALTER TABLE qa_pour_cards DROP COLUMN check_lines_json;
DROP INDEX IF EXISTS qa_checklists_force_key;
DROP INDEX IF EXISTS qa_test_plans_change_id_idx;
DROP INDEX IF EXISTS qa_checklists_change_id_idx;
ALTER TABLE qa_test_plans DROP COLUMN change_id;
ALTER TABLE qa_checklists DROP COLUMN change_id;
DROP TABLE IF EXISTS qa_line_settings;
