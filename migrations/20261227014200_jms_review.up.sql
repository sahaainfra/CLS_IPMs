ALTER TABLE ctr_measurements ADD COLUMN review_json TEXT;
ALTER TABLE ctr_measurement_lines ADD COLUMN site_milli INTEGER;
ALTER TABLE ctr_measurement_lines ADD COLUMN correction_of TEXT REFERENCES ctr_measurement_lines(id);
ALTER TABLE bill_client_lines ADD COLUMN boq_line_id TEXT REFERENCES proj_boq_lines(id);
ALTER TABLE bill_client_lines ADD COLUMN certified_milli INTEGER;
CREATE TABLE IF NOT EXISTS qa_ncrs(
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),project_id TEXT NOT NULL,
 created_by TEXT NOT NULL,created_at TEXT NOT NULL,updated_by TEXT NOT NULL,updated_at TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL, severity TEXT NOT NULL, status TEXT NOT NULL, location TEXT NOT NULL, activity_id TEXT REFERENCES plan_activities(id),
 responsible_type TEXT NOT NULL,responsible_id TEXT NOT NULL,ctr_wo_item_id TEXT REFERENCES ctr_work_order_items(id),
 defect TEXT NOT NULL, resolution TEXT, reduced_rate_paise INTEGER CHECK(reduced_rate_paise>=0), verified_by TEXT,
 UNIQUE(company_id,reference),FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS qa_ncrs_company_id_idx ON qa_ncrs(company_id);
CREATE INDEX IF NOT EXISTS qa_ncrs_project_id_idx ON qa_ncrs(project_id);
CREATE INDEX IF NOT EXISTS qa_ncrs_activity_id_idx ON qa_ncrs(activity_id);
CREATE INDEX IF NOT EXISTS qa_ncrs_ctr_wo_item_id_idx ON qa_ncrs(ctr_wo_item_id);
CREATE INDEX IF NOT EXISTS ctr_measurement_lines_correction_of_idx ON ctr_measurement_lines(correction_of);
CREATE INDEX IF NOT EXISTS bill_client_lines_boq_line_id_idx ON bill_client_lines(boq_line_id);
CREATE VIEW ctr_jms_ncrs AS
 SELECT l.id line_id,n.* FROM ctr_measurement_lines l
 JOIN ctr_work_order_items i ON i.id=l.work_order_item_id
 JOIN ctr_work_orders o ON o.id=i.work_order_id
 JOIN ctr_subcontractors s ON s.id=o.subcontractor_id
 JOIN qa_ncrs n ON n.company_id=l.company_id AND n.project_id=l.project_id AND
 (n.ctr_wo_item_id=i.id OR (n.location=l.location AND n.activity_id=l.activity_id AND n.responsible_type='SUBCONTRACTOR' AND n.responsible_id=s.partner_id))
 WHERE n.deleted_at IS NULL AND l.deleted_at IS NULL;
CREATE TRIGGER ctr_jms_bill_insert BEFORE INSERT ON ctr_bill_lines
 WHEN NEW.deleted_at IS NULL AND NEW.measurement_id IS NOT NULL AND NOT EXISTS(
 SELECT 1 FROM ctr_measurements m JOIN ctr_measurement_lines l ON l.measurement_id=m.id
 JOIN ctr_bills b ON b.id=NEW.bill_id AND b.work_order_id=m.work_order_id
 WHERE m.id=NEW.measurement_id AND l.work_order_item_id=NEW.work_order_item_id
 AND m.company_id=NEW.company_id AND m.project_id=NEW.project_id AND m.state IN ('APPROVED','BILLED')
 AND m.deleted_at IS NULL AND l.deleted_at IS NULL
 AND NOT EXISTS(SELECT 1 FROM ctr_jms_ncrs n WHERE n.line_id=l.id AND n.status IN ('OPEN','RECTIFIED','CLOSURE_REVIEW','CONCESSION_REVIEW'))
 AND NEW.rate_paise<=coalesce((SELECT min(reduced_rate_paise) FROM ctr_jms_ncrs n WHERE n.line_id=l.id AND n.status='CONCESSION_APPROVED'),NEW.rate_paise)
 AND (m.page_end IS NULL OR ((CASE WHEN l.correction_of IS NULL THEN NEW.quantity_milli>=0 ELSE NEW.quantity_milli<0 END) AND abs(NEW.quantity_milli)+coalesce((SELECT sum(abs(x.quantity_milli)) FROM ctr_bill_lines x JOIN ctr_bills y ON y.id=x.bill_id WHERE x.measurement_id=m.id AND x.work_order_item_id=l.work_order_item_id AND x.id<>NEW.id AND x.deleted_at IS NULL AND y.deleted_at IS NULL AND y.state NOT IN ('CANCELLED','REJECTED','WITHDRAWN')),0)<=l.quantity_milli))
 ) BEGIN SELECT RAISE(ABORT,'Measurement not ready to bill'); END;
CREATE TRIGGER ctr_jms_bill_update BEFORE UPDATE ON ctr_bill_lines
 WHEN NEW.deleted_at IS NULL AND NEW.measurement_id IS NOT NULL AND NOT EXISTS(
 SELECT 1 FROM ctr_measurements m JOIN ctr_measurement_lines l ON l.measurement_id=m.id
 JOIN ctr_bills b ON b.id=NEW.bill_id AND b.work_order_id=m.work_order_id
 WHERE m.id=NEW.measurement_id AND l.work_order_item_id=NEW.work_order_item_id
 AND m.company_id=NEW.company_id AND m.project_id=NEW.project_id AND m.state IN ('APPROVED','BILLED')
 AND m.deleted_at IS NULL AND l.deleted_at IS NULL
 AND NOT EXISTS(SELECT 1 FROM ctr_jms_ncrs n WHERE n.line_id=l.id AND n.status IN ('OPEN','RECTIFIED','CLOSURE_REVIEW','CONCESSION_REVIEW'))
 AND NEW.rate_paise<=coalesce((SELECT min(reduced_rate_paise) FROM ctr_jms_ncrs n WHERE n.line_id=l.id AND n.status='CONCESSION_APPROVED'),NEW.rate_paise)
 AND (m.page_end IS NULL OR ((CASE WHEN l.correction_of IS NULL THEN NEW.quantity_milli>=0 ELSE NEW.quantity_milli<0 END) AND abs(NEW.quantity_milli)+coalesce((SELECT sum(abs(x.quantity_milli)) FROM ctr_bill_lines x JOIN ctr_bills y ON y.id=x.bill_id WHERE x.measurement_id=m.id AND x.work_order_item_id=l.work_order_item_id AND x.id<>NEW.id AND x.deleted_at IS NULL AND y.deleted_at IS NULL AND y.state NOT IN ('CANCELLED','REJECTED','WITHDRAWN')),0)<=l.quantity_milli))
 ) BEGIN SELECT RAISE(ABORT,'Measurement not ready to bill'); END;
DROP TRIGGER IF EXISTS ctr_measured_insert;
CREATE TRIGGER IF NOT EXISTS ctr_measured_insert BEFORE INSERT ON ctr_measurement_lines
WHEN NEW.deleted_at IS NULL BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM ctr_measurement_limits i JOIN ctr_measurements m ON m.work_order_id=i.work_order_id
 WHERE m.id=NEW.measurement_id AND m.deleted_at IS NULL AND i.item_id=NEW.work_order_item_id AND i.company_id=NEW.company_id AND i.project_id=NEW.project_id
 AND (i.prior_required=0 OR i.approved_on IS NULL OR m.measured_from>=i.approved_on))
 THEN RAISE(ABORT,'Extra item not approved before the work: start an amendment') END;
 SELECT CASE WHEN (CASE WHEN NEW.correction_of IS NULL THEN NEW.quantity_milli ELSE 0 END)+i.certified_milli+coalesce((SELECT sum(CASE WHEN l.correction_of IS NULL THEN l.quantity_milli WHEN m.state IN ('APPROVED','BILLED') THEN -l.quantity_milli ELSE 0 END) FROM ctr_measurement_lines l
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
 SELECT CASE WHEN (CASE WHEN NEW.correction_of IS NULL THEN NEW.quantity_milli ELSE 0 END)+i.certified_milli+coalesce((SELECT sum(CASE WHEN l.correction_of IS NULL THEN l.quantity_milli WHEN m.state IN ('APPROVED','BILLED') THEN -l.quantity_milli ELSE 0 END) FROM ctr_measurement_lines l
 JOIN ctr_measurements m ON l.measurement_id=m.id WHERE l.id<>OLD.id AND l.work_order_item_id=i.item_id AND m.deleted_at IS NULL AND l.deleted_at IS NULL
 AND m.state NOT IN ('CANCELLED','WITHDRAWN','REJECTED')),0)>i.allowed THEN RAISE(ABORT,'Needs an amendment') END
 FROM ctr_measurement_limits i WHERE i.item_id=NEW.work_order_item_id;
END;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/measurement-abstract',group_name,group_order,'Abstract of quantities','ctr.jms.view','folder','ff.ctr.p1709',1,33,'2026-12-27','2026-12-27','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/ready-to-bill',group_name,group_order,'Ready to bill','ctr.jms.view','folder','ff.ctr.p1709',1,34,'2026-12-27','2026-12-27','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/ncr-holds',group_name,group_order,'NCR holds','ctr.jms.view','folder','ff.ctr.p1709',1,35,'2026-12-27','2026-12-27','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/sub-bills/new',group_name,group_order,'New bill','ctr.jms.check','folder','ff.ctr.p1709',0,36,'2026-12-27','2026-12-27','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
-- A quality hold may arrive after a draft was prepared.
CREATE TRIGGER ctr_jms_bill_release BEFORE UPDATE OF state ON ctr_bills
WHEN NEW.state IN ('SUBMITTED','APPROVED') AND NEW.state<>OLD.state AND EXISTS(
 SELECT 1 FROM ctr_bill_lines x WHERE x.bill_id=NEW.id AND x.deleted_at IS NULL
 AND NOT EXISTS(
   SELECT 1 FROM ctr_measurements m JOIN ctr_measurement_lines l ON l.measurement_id=m.id
   WHERE m.id=x.measurement_id AND m.work_order_id=NEW.work_order_id AND l.work_order_item_id=x.work_order_item_id
   AND m.company_id=NEW.company_id AND m.project_id=NEW.project_id AND m.state IN ('APPROVED','BILLED')
   AND m.deleted_at IS NULL AND l.deleted_at IS NULL
   AND NOT EXISTS(SELECT 1 FROM ctr_jms_ncrs n WHERE n.line_id=l.id AND
     (n.status IN ('OPEN','RECTIFIED','CLOSURE_REVIEW','CONCESSION_REVIEW') OR
     (n.status='CONCESSION_APPROVED' AND n.reduced_rate_paise<x.rate_paise)))
 ))
BEGIN SELECT RAISE(ABORT,'Measurement not ready to bill'); END;
