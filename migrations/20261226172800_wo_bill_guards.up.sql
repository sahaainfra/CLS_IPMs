CREATE INDEX IF NOT EXISTS ctr_wo_revisions_company_id_idx ON ctr_wo_revisions(company_id);
CREATE INDEX IF NOT EXISTS ctr_wo_revisions_project_id_idx ON ctr_wo_revisions(project_id);
CREATE INDEX IF NOT EXISTS ctr_pv_indices_project_id_idx ON ctr_pv_indices(project_id);
CREATE INDEX IF NOT EXISTS ctr_pv_periods_company_id_idx ON ctr_pv_periods(company_id);
CREATE INDEX IF NOT EXISTS ctr_pv_periods_project_id_idx ON ctr_pv_periods(project_id);
CREATE INDEX IF NOT EXISTS ctr_pv_periods_work_order_id_idx ON ctr_pv_periods(work_order_id);
CREATE TRIGGER IF NOT EXISTS ctr_bill_extra_insert BEFORE INSERT ON ctr_bill_lines
 WHEN NEW.deleted_at IS NULL BEGIN
 SELECT CASE WHEN NOT EXISTS(
   SELECT 1 FROM ctr_bills b JOIN ctr_work_order_items i ON i.work_order_id=b.work_order_id
   LEFT JOIN ctr_measurements m ON m.id=NEW.measurement_id AND m.work_order_id=b.work_order_id AND m.deleted_at IS NULL
   WHERE i.id=NEW.work_order_item_id AND i.deleted_at IS NULL AND b.id=NEW.bill_id AND b.deleted_at IS NULL
   AND b.company_id=NEW.company_id AND b.project_id=NEW.project_id AND (NEW.measurement_id IS NULL OR m.id IS NOT NULL)
   AND (json_extract(i.work_detail,'$.extraApprovedOn') IS NULL OR
     coalesce(m.measured_from,b.period_from)>=json_extract(i.work_detail,'$.extraApprovedOn') OR
     (json_extract(i.work_detail,'$.approvedAfterWork')=1 AND length(trim(json_extract(i.work_detail,'$.lateReason')))>=10
       AND coalesce(m.measured_from,b.period_from)>=json_extract(i.work_detail,'$.workFrom')))
 ) THEN RAISE(ABORT,'Extra item needs PD approval and reason before billing') END;
END;
CREATE TRIGGER IF NOT EXISTS ctr_bill_extra_update BEFORE UPDATE OF bill_id,work_order_item_id,measurement_id,deleted_at ON ctr_bill_lines
 WHEN NEW.deleted_at IS NULL BEGIN
 SELECT CASE WHEN NOT EXISTS(
   SELECT 1 FROM ctr_bills b JOIN ctr_work_order_items i ON i.work_order_id=b.work_order_id
   LEFT JOIN ctr_measurements m ON m.id=NEW.measurement_id AND m.work_order_id=b.work_order_id AND m.deleted_at IS NULL
   WHERE i.id=NEW.work_order_item_id AND i.deleted_at IS NULL AND b.id=NEW.bill_id AND b.deleted_at IS NULL
   AND b.company_id=NEW.company_id AND b.project_id=NEW.project_id AND (NEW.measurement_id IS NULL OR m.id IS NOT NULL)
   AND (json_extract(i.work_detail,'$.extraApprovedOn') IS NULL OR
     coalesce(m.measured_from,b.period_from)>=json_extract(i.work_detail,'$.extraApprovedOn') OR
     (json_extract(i.work_detail,'$.approvedAfterWork')=1 AND length(trim(json_extract(i.work_detail,'$.lateReason')))>=10
       AND coalesce(m.measured_from,b.period_from)>=json_extract(i.work_detail,'$.workFrom')))
 ) THEN RAISE(ABORT,'Extra item needs PD approval and reason before billing') END;
END;
