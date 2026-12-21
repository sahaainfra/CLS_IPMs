CREATE TABLE IF NOT EXISTS mdm_catalog (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),project_id TEXT NOT NULL,
 page TEXT NOT NULL CHECK(page IN ('categories','rates','partners','approvals','migration')),
 code TEXT NOT NULL,name TEXT NOT NULL,details TEXT NOT NULL,effective_on TEXT NOT NULL DEFAULT '',
 rate_paise INTEGER CHECK(rate_paise>0),source_id TEXT,source_version INTEGER,
 state TEXT NOT NULL DEFAULT 'DRAFT',created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,
 deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS mdm_catalog_scope ON mdm_catalog(project_id,company_id,page,state);
CREATE UNIQUE INDEX IF NOT EXISTS mdm_catalog_active ON mdm_catalog(company_id,project_id,page,code,effective_on)
 WHERE deleted_at IS NULL AND state='APPROVED';
CREATE TABLE IF NOT EXISTS mdm_item_specs (
 id TEXT PRIMARY KEY REFERENCES mdm_changes(id), company_id TEXT NOT NULL REFERENCES core_companies(id),
 category_id TEXT NOT NULL REFERENCES mdm_catalog(id), steward_id TEXT NOT NULL REFERENCES iam_users(id),
 item_id TEXT REFERENCES mdm_items(id),reorder_level_milli INTEGER,reorder_quantity_milli INTEGER,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,
 deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS mdm_spec_company ON mdm_item_specs(company_id,category_id);
CREATE INDEX IF NOT EXISTS mdm_spec_category ON mdm_item_specs(category_id);
CREATE INDEX IF NOT EXISTS mdm_spec_steward ON mdm_item_specs(steward_id);
CREATE UNIQUE INDEX IF NOT EXISTS mdm_spec_item ON mdm_item_specs(item_id);
CREATE INDEX IF NOT EXISTS mdm_check_name ON mdm_items(company_id,project_id,in_use,name,hsn) WHERE deleted_at IS NULL;
INSERT INTO wf_definitions(id,created_at,updated_at,created_by,updated_by,chain,revision,active,steps)
VALUES ('MDM_STEWARD:1','2026-12-21','2026-12-21','migration','migration','MDM_STEWARD',1,1,'[{"code":"STEWARD","role":"MDSTEW","label":"Category steward"}]') ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET permission='mdm.record.view' WHERE id='/admin/items/new';
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/admin/items/categories','Masters',17,'Item Categories & Attribute Templates','mdm.record.view','folder','ff.mdm.p0603',1,8,'2026-12-21','2026-12-21','migration','migration'),
('/admin/items/migration','Masters',17,'Item Migration','mdm.item.migrate','folder','ff.mdm.p0603',1,9,'2026-12-21','2026-12-21','migration','migration'),
('/admin/rate-library','Masters',17,'Resource Rate Library','mdm.analyse.view','folder','ff.mdm.p0603',1,10,'2026-12-21','2026-12-21','migration','migration'),
('/admin/partners','Masters',17,'Business Partners','mdm.partner.edit','folder','ff.mdm.p0603',1,11,'2026-12-21','2026-12-21','migration','migration'),
('/admin/partners/approvals','Masters',17,'Partner Approvals & Bank Changes','mdm.partner.queue','folder','ff.mdm.p0603',1,12,'2026-12-21','2026-12-21','migration','migration'),
('/admin/items/item','Masters',17,'Item','mdm.record.view','folder','ff.mdm.p0603',0,13,'2026-12-21','2026-12-21','migration','migration'),
('/admin/partners/partner','Masters',17,'Partner 360','mdm.partner.edit','folder','ff.mdm.p0603',0,14,'2026-12-21','2026-12-21','migration','migration'),
('/admin/partners/new','Masters',17,'Partner Registration','mdm.partner.edit','folder','ff.mdm.p0603',0,15,'2026-12-21','2026-12-21','migration','migration') ON CONFLICT DO NOTHING;
