DELETE FROM wf_definitions WHERE id='QA_NCR_CONCESSION:1' AND NOT EXISTS(SELECT 1 FROM wf_instances WHERE doc_type='QA_NCR_CONCESSION');
DROP VIEW IF EXISTS ctr_jms_ncrs;
CREATE VIEW ctr_jms_ncrs AS
 SELECT l.id line_id,n.* FROM ctr_measurement_lines l
 JOIN ctr_work_order_items i ON i.id=l.work_order_item_id
 JOIN ctr_work_orders o ON o.id=i.work_order_id
 JOIN ctr_subcontractors s ON s.id=o.subcontractor_id
 JOIN qa_ncrs n ON n.company_id=l.company_id AND n.project_id=l.project_id AND
 (n.ctr_wo_item_id=i.id OR (n.location=l.location AND n.activity_id=l.activity_id AND n.responsible_type='SUBCONTRACTOR' AND n.responsible_id=s.partner_id))
 WHERE n.deleted_at IS NULL AND l.deleted_at IS NULL;
DROP TABLE IF EXISTS qa_ncr_comments;
DROP TABLE IF EXISTS qa_capa_actions;
DROP TABLE IF EXISTS qa_ncr_costs;
DROP INDEX IF EXISTS qa_ncrs_consultant_by_idx;
ALTER TABLE qa_ncrs DROP COLUMN consultant_at;
ALTER TABLE qa_ncrs DROP COLUMN consultant_by;
ALTER TABLE qa_ncrs DROP COLUMN consultant_state;
ALTER TABLE qa_ncrs DROP COLUMN structural;
ALTER TABLE qa_ncrs DROP COLUMN concession_reason;
ALTER TABLE qa_ncrs DROP COLUMN plan_due_on;
ALTER TABLE qa_ncrs DROP COLUMN plan_by;
ALTER TABLE qa_ncrs DROP COLUMN plan;
ALTER TABLE qa_ncrs DROP COLUMN repair_photo_ids_json;
ALTER TABLE qa_ncrs DROP COLUMN photo_ids_json;
