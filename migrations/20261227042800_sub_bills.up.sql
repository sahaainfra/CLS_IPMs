ALTER TABLE ctr_bills ADD COLUMN bill_json TEXT;
ALTER TABLE ctr_bills ADD COLUMN carried_paise INTEGER NOT NULL DEFAULT 0 CHECK(carried_paise>=0);
ALTER TABLE ctr_bills ADD COLUMN msme_on TEXT;
ALTER TABLE ctr_bills ADD COLUMN paid_paise INTEGER NOT NULL DEFAULT 0 CHECK(paid_paise>=0);
ALTER TABLE ctr_debit_notes ADD COLUMN cost_code TEXT;
ALTER TABLE ctr_debit_notes ADD COLUMN budget_line_id TEXT;
CREATE UNIQUE INDEX ctr_one_bill_draft ON ctr_bills(work_order_id) WHERE state='DRAFT' AND deleted_at IS NULL AND bill_json IS NOT NULL;
CREATE INDEX ctr_recovered_source ON ctr_bill_adjustments(company_id,project_id,source_type,source_id);
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/sub-bills',group_name,group_order,'RA bills','ctr.subbill.view','folder','ff.ctr.p1710',1,37,'2026-12-27','2026-12-27','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub';
UPDATE ui_navigation_entries SET flag='ff.ctr.p1710',permission='ctr.subbill.create' WHERE id='/ctr/sub-bills/new';
