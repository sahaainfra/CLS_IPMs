-- Signed evidence and commercial snapshots stay on the version that was approved.
ALTER TABLE ctr_work_orders ADD COLUMN order_detail TEXT CHECK(order_detail IS NULL OR json_valid(order_detail));
ALTER TABLE ctr_work_orders ADD COLUMN issued_at TEXT;
ALTER TABLE ctr_work_orders ADD COLUMN accepted_at TEXT;
ALTER TABLE ctr_work_orders ADD COLUMN acceptance TEXT CHECK(acceptance IS NULL OR json_valid(acceptance));
ALTER TABLE ctr_work_order_items ADD COLUMN work_detail TEXT CHECK(work_detail IS NULL OR json_valid(work_detail));
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/work-orders',group_name,group_order,'Work orders','ctr.workorder.view','folder','ff.ctr.p1706',1,26,'2026-12-26','2026-12-26','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub';
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/work-orders/new',group_name,group_order,'New work order','ctr.workorder.create','folder','ff.ctr.p1706',0,27,'2026-12-26','2026-12-26','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub';
UPDATE wf_definitions SET active=0 WHERE id='CTR_WO_RELEASE:1';
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by)
 VALUES ('CTR_WO_RELEASE:2','CTR_WO_RELEASE',2,'[{"code": "PROCMGR", "role": "PROCMGR", "label": "Procurement Manager", "when": {"field": "makerRole", "except": "PROCMGR"}, "reason": "maker is the Procurement Manager"}, {"code": "FIN", "role": "ACCMGR", "label": "Finance"}, {"code": "DIR", "role": "DIR", "label": "Director", "when": {"field": "negative", "equals": true}, "reason": "No negative margin"}]',1,'2026-12-26','migration','2026-12-26','migration');
CREATE TRIGGER ctr_measurements_order_ins BEFORE INSERT ON ctr_measurements
WHEN NOT EXISTS (SELECT 1 FROM ctr_work_orders o WHERE o.id=NEW.work_order_id AND o.company_id=NEW.company_id AND o.project_id=NEW.project_id AND o.deleted_at IS NULL AND o.state IN ('APPROVED','ISSUED'))
BEGIN
 SELECT RAISE(ABORT,'Approve the work order before measurement');
END;
CREATE TRIGGER ctr_measurements_order_upd BEFORE UPDATE OF work_order_id,project_id,company_id ON ctr_measurements
WHEN NOT EXISTS (SELECT 1 FROM ctr_work_orders o WHERE o.id=NEW.work_order_id AND o.company_id=NEW.company_id AND o.project_id=NEW.project_id AND o.deleted_at IS NULL AND o.state IN ('APPROVED','ISSUED'))
BEGIN
 SELECT RAISE(ABORT,'Approve the work order before measurement');
END;
CREATE TRIGGER ctr_bills_order_ins BEFORE INSERT ON ctr_bills
WHEN NOT EXISTS (SELECT 1 FROM ctr_work_orders o WHERE o.id=NEW.work_order_id AND o.company_id=NEW.company_id AND o.project_id=NEW.project_id AND o.deleted_at IS NULL AND ((o.state='ISSUED' AND o.accepted_at IS NOT NULL) OR (o.source='OPENING' AND o.state='APPROVED')))
BEGIN
 SELECT RAISE(ABORT,'Accept the work order before billing');
END;
CREATE TRIGGER ctr_bills_order_upd BEFORE UPDATE OF work_order_id,project_id,company_id ON ctr_bills
WHEN NOT EXISTS (SELECT 1 FROM ctr_work_orders o WHERE o.id=NEW.work_order_id AND o.company_id=NEW.company_id AND o.project_id=NEW.project_id AND o.deleted_at IS NULL AND ((o.state='ISSUED' AND o.accepted_at IS NOT NULL) OR (o.source='OPENING' AND o.state='APPROVED')))
BEGIN
 SELECT RAISE(ABORT,'Accept the work order before billing');
END;
