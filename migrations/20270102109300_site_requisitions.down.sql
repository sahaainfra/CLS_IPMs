DROP TABLE IF EXISTS inv_requisition_elements;
DROP INDEX IF EXISTS inv_requisitions_source_work_item_id_idx;
ALTER TABLE inv_requisitions DROP COLUMN source_work_item_id;
