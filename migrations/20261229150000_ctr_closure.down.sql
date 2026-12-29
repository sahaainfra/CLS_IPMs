DELETE FROM ui_navigation_entries WHERE id IN ('/ctr/closing','/ctr/no-dues','/ctr/completion-certificates');
DELETE FROM wf_definitions WHERE id='CTR_WO_CLOSE:2' AND NOT EXISTS(SELECT 1 FROM wf_instances WHERE definition_id='CTR_WO_CLOSE:2');
UPDATE wf_definitions SET active=1 WHERE id='CTR_WO_CLOSE:1' AND NOT EXISTS(SELECT 1 FROM wf_definitions WHERE id='CTR_WO_CLOSE:2');
DROP INDEX IF EXISTS ctr_closures_order_idx;
ALTER TABLE ctr_sub_guarantees DROP COLUMN returned_on;
ALTER TABLE ctr_measurements DROP COLUMN final;
