-- The certificates, statements and challans of tax deducted at source.
CREATE TABLE IF NOT EXISTS mdm_tds_forms (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL, old_code TEXT NOT NULL DEFAULT '', name TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('CERTIFICATE','STATEMENT','CHALLAN')),
 effective_from TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','BLOCKED'))
);
CREATE UNIQUE INDEX IF NOT EXISTS mdm_tds_forms_code_key ON mdm_tds_forms(company_id,code) WHERE deleted_at IS NULL;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/admin/master-data/common/tds-sections','Finance',11,'TDS/TCS Sections','mdm.record.view','folder','ff.mdm.p0602',1,27,'2026-12-24','2026-12-24','migration','migration'),
('/admin/master-data/common/tds-forms','Finance',11,'TDS Forms','mdm.record.view','folder','ff.mdm.p16608',1,28,'2026-12-24','2026-12-24','migration','migration'),
('/admin/master-data/common/currencies','Finance',11,'Currencies and Exchange Rates','mdm.record.view','folder','ff.mdm.p0602',1,29,'2026-12-24','2026-12-24','migration','migration'),
('/admin/master-data/common/banks','Finance',11,'Banks and IFSC','mdm.record.view','folder','ff.mdm.p0602',1,30,'2026-12-24','2026-12-24','migration','migration'),
('/admin/master-data/common/payment-terms','Finance',11,'Payment and Delivery Terms','mdm.record.view','folder','ff.mdm.p0602',1,31,'2026-12-24','2026-12-24','migration','migration')
ON CONFLICT DO NOTHING;
