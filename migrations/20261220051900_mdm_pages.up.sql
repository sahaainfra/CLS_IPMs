CREATE TABLE IF NOT EXISTS mdm_item_profiles (
 id TEXT PRIMARY KEY REFERENCES mdm_items(id), company_id TEXT NOT NULL REFERENCES core_companies(id),
 category TEXT NOT NULL, unit TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,
 deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS mdm_profiles_company ON mdm_item_profiles(company_id,category);
-- Published common masters and proposed revisions share a lifecycle. Live items remain in mdm_items.
CREATE TABLE IF NOT EXISTS mdm_changes (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),project_id TEXT NOT NULL,
 page TEXT NOT NULL CHECK(page IN ('change-requests','duplicates','uom','gst-rates','hsn-sac','items')),
 code TEXT NOT NULL,name TEXT NOT NULL,details TEXT NOT NULL,effective_on TEXT NOT NULL DEFAULT '',
 rate_milli INTEGER CHECK(rate_milli BETWEEN 0 AND 100000),source_id TEXT,source_version INTEGER,
 state TEXT NOT NULL DEFAULT 'DRAFT',created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,
 deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS mdm_changes_scope ON mdm_changes(project_id,company_id,page,state);
CREATE UNIQUE INDEX IF NOT EXISTS mdm_active_codes ON mdm_changes(company_id,project_id,page,code,effective_on)
 WHERE deleted_at IS NULL AND state='APPROVED' AND page IN ('uom','gst-rates','hsn-sac');
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
SELECT 'ff.mdm.p0603:' || scope || ':' || target,'ff.mdm.p0603',scope,target,enabled,'mdm_pages','2026-12-20','migration','2026-12-20','migration'
FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
WHERE true ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET permission='pay.payroll.view' WHERE id='/admin/master-data/common/pay-components';
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/mdm/home','Masters',17,'Item Master home','mdm.record.view','folder','ff.mdm.p0603',1,0,'2026-12-20','2026-12-20','migration','migration'),
('/admin/master-data/change-requests','Masters',17,'Master Change Requests','mdm.record.view','folder','ff.mdm.p0603',1,1,'2026-12-20','2026-12-20','migration','migration'),
('/admin/master-data/duplicates','Masters',17,'Duplicate Candidates','mdm.governance.view','folder','ff.mdm.p0603',1,2,'2026-12-20','2026-12-20','migration','migration'),
('/admin/master-data/common/uom','Masters',17,'Units of Measure','mdm.record.view','folder','ff.mdm.p0603',1,3,'2026-12-20','2026-12-20','migration','migration'),
('/admin/master-data/common/gst-rates','Masters',17,'GST Rates','mdm.record.view','folder','ff.mdm.p0603',1,4,'2026-12-20','2026-12-20','migration','migration'),
('/admin/master-data/common/hsn-sac','Masters',17,'HSN/SAC Codes','mdm.record.view','folder','ff.mdm.p0603',1,5,'2026-12-20','2026-12-20','migration','migration'),
('/admin/items','Masters',17,'Item Master','mdm.record.view','folder','ff.mdm.p0603',1,6,'2026-12-20','2026-12-20','migration','migration'),
('/admin/items/new','Masters',17,'New item','mdm.item.create','folder','ff.mdm.p0603',0,7,'2026-12-20','2026-12-20','migration','migration') ON CONFLICT DO NOTHING;
