DROP TRIGGER IF EXISTS ctr_jms_bill_release;
DROP TRIGGER IF EXISTS ctr_measured_insert;
CREATE TRIGGER IF NOT EXISTS ctr_measured_insert BEFORE INSERT ON ctr_measurement_lines
WHEN NEW.deleted_at IS NULL BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM ctr_measurement_limits i JOIN ctr_measurements m ON m.work_order_id=i.work_order_id
 WHERE m.id=NEW.measurement_id AND m.deleted_at IS NULL AND i.item_id=NEW.work_order_item_id AND i.company_id=NEW.company_id AND i.project_id=NEW.project_id
 AND (i.prior_required=0 OR i.approved_on IS NULL OR m.measured_from>=i.approved_on))
 THEN RAISE(ABORT,'Extra item not approved before the work: start an amendment') END;
 SELECT CASE WHEN NEW.quantity_milli+i.certified_milli+coalesce((SELECT sum(l.quantity_milli) FROM ctr_measurement_lines l
 JOIN ctr_measurements m ON l.measurement_id=m.id WHERE l.work_order_item_id=i.item_id AND m.deleted_at IS NULL AND l.deleted_at IS NULL
 AND m.state NOT IN ('CANCELLED','WITHDRAWN','REJECTED')),0)>i.allowed THEN RAISE(ABORT,'Needs an amendment') END
 FROM ctr_measurement_limits i WHERE i.item_id=NEW.work_order_item_id;
END;
DROP TRIGGER IF EXISTS ctr_measured_update;
CREATE TRIGGER IF NOT EXISTS ctr_measured_update BEFORE UPDATE OF measurement_id,work_order_item_id,quantity_milli,deleted_at ON ctr_measurement_lines
WHEN NEW.deleted_at IS NULL BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM ctr_measurement_limits i JOIN ctr_measurements m ON m.work_order_id=i.work_order_id
 WHERE m.id=NEW.measurement_id AND m.deleted_at IS NULL AND i.item_id=NEW.work_order_item_id AND i.company_id=NEW.company_id AND i.project_id=NEW.project_id
 AND (i.prior_required=0 OR i.approved_on IS NULL OR m.measured_from>=i.approved_on))
 THEN RAISE(ABORT,'Extra item not approved before the work: start an amendment') END;
 SELECT CASE WHEN NEW.quantity_milli+i.certified_milli+coalesce((SELECT sum(l.quantity_milli) FROM ctr_measurement_lines l
 JOIN ctr_measurements m ON l.measurement_id=m.id WHERE l.id<>OLD.id AND l.work_order_item_id=i.item_id AND m.deleted_at IS NULL AND l.deleted_at IS NULL
 AND m.state NOT IN ('CANCELLED','WITHDRAWN','REJECTED')),0)>i.allowed THEN RAISE(ABORT,'Needs an amendment') END
 FROM ctr_measurement_limits i WHERE i.item_id=NEW.work_order_item_id;
END;
DROP TRIGGER IF EXISTS ctr_jms_bill_update;
DROP TRIGGER IF EXISTS ctr_jms_bill_insert;
DROP VIEW IF EXISTS ctr_jms_ncrs;
DROP INDEX IF EXISTS bill_client_lines_boq_line_id_idx;
DROP INDEX IF EXISTS ctr_measurement_lines_correction_of_idx;
DROP INDEX IF EXISTS qa_ncrs_ctr_wo_item_id_idx;
DROP INDEX IF EXISTS qa_ncrs_activity_id_idx;
DROP INDEX IF EXISTS qa_ncrs_project_id_idx;
DROP INDEX IF EXISTS qa_ncrs_company_id_idx;
DROP TABLE IF EXISTS qa_ncrs;
ALTER TABLE bill_client_lines DROP COLUMN certified_milli;
ALTER TABLE bill_client_lines DROP COLUMN boq_line_id;
ALTER TABLE ctr_measurement_lines DROP COLUMN correction_of;
ALTER TABLE ctr_measurement_lines DROP COLUMN site_milli;
ALTER TABLE ctr_measurements DROP COLUMN review_json;
DELETE FROM ui_navigation_entries WHERE id IN ('/ctr/measurement-abstract','/ctr/ready-to-bill','/ctr/ncr-holds','/ctr/sub-bills/new') AND created_by='migration';
