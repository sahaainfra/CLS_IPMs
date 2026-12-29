-- ERP-380: the partner master holds the tax numbers and the bank accounts of a
-- partner. The numbers themselves stand in the details of mdm_catalog; the
-- first table finds them again. A partner is one firm in the whole company, so
-- the three registers go by its code, not by the row of one project.
CREATE TABLE IF NOT EXISTS mdm_partner_ids (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 partner_code TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('PAN','GSTIN','TAN','MSME','COMPANY')), value TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS mdm_partner_ids_value ON mdm_partner_ids(company_id,kind,value,partner_code) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS mdm_partner_ids_partner ON mdm_partner_ids(company_id,partner_code);
CREATE TABLE IF NOT EXISTS mdm_partner_groups (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 group_key TEXT NOT NULL, partner_code TEXT NOT NULL, reason TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS mdm_partner_groups_partner ON mdm_partner_groups(company_id,partner_code) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS mdm_partner_groups_key ON mdm_partner_groups(company_id,group_key);
CREATE TABLE IF NOT EXISTS mdm_partner_changes (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 project_id TEXT NOT NULL, reference TEXT NOT NULL, partner_id TEXT NOT NULL REFERENCES mdm_catalog(id), partner_code TEXT NOT NULL,
 statutory INTEGER NOT NULL DEFAULT 0 CHECK(statutory IN (0,1)), bank INTEGER NOT NULL DEFAULT 0 CHECK(bank IN (0,1)),
 old_values TEXT NOT NULL, new_values TEXT NOT NULL, reason TEXT NOT NULL, withdraw_reason TEXT,
 check_state TEXT NOT NULL DEFAULT 'NOT_CHECKED' CHECK(check_state IN ('NOT_CHECKED','NAME_MATCHES','NAME_DIFFERS','FAILED')),
 checked_name TEXT, checked_by TEXT, checked_on TEXT, approved_on TEXT,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','APPROVED','REJECTED','WITHDRAWN')),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS mdm_partner_changes_open ON mdm_partner_changes(company_id,partner_code) WHERE state IN ('DRAFT','SUBMITTED','RETURNED') AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS mdm_partner_changes_reference ON mdm_partner_changes(company_id,reference);
CREATE INDEX IF NOT EXISTS mdm_partner_changes_project ON mdm_partner_changes(project_id,company_id,state);
CREATE INDEX IF NOT EXISTS mdm_partner_changes_partner ON mdm_partner_changes(partner_id);
CREATE TABLE IF NOT EXISTS mdm_partner_banks (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 partner_code TEXT NOT NULL, holder TEXT NOT NULL, ifsc TEXT NOT NULL, bank TEXT NOT NULL, branch TEXT NOT NULL,
 account_type TEXT NOT NULL DEFAULT '' CHECK(account_type IN ('','CURRENT','SAVINGS','CASH_CREDIT','OVERDRAFT')),
 number_sealed TEXT NOT NULL, number_last4 TEXT NOT NULL CHECK(length(number_last4)=4),
 is_primary INTEGER NOT NULL DEFAULT 0 CHECK(is_primary IN (0,1)), proof_file_id TEXT,
 check_state TEXT NOT NULL DEFAULT 'NOT_CHECKED' CHECK(check_state IN ('NOT_CHECKED','NAME_MATCHES','NAME_DIFFERS','FAILED')),
 checked_name TEXT, checked_by TEXT, checked_on TEXT,
 changed_on TEXT NOT NULL, payable_from TEXT NOT NULL, source TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','STOPPED'))
);
CREATE UNIQUE INDEX IF NOT EXISTS mdm_partner_banks_primary ON mdm_partner_banks(company_id,partner_code) WHERE is_primary=1 AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS mdm_partner_banks_partner ON mdm_partner_banks(company_id,partner_code,state);
CREATE INDEX IF NOT EXISTS mdm_partner_banks_ending ON mdm_partner_banks(company_id,number_last4);
-- The GSTIN that a partner had already is found from now on.
INSERT INTO mdm_partner_ids(id,company_id,created_at,created_by,updated_at,updated_by,partner_code,kind,value)
SELECT company_id || ':GSTIN:' || code || ':' || json_extract(details,'$.gstin'),company_id,'2026-12-30','migration','2026-12-30','migration',code,'GSTIN',json_extract(details,'$.gstin')
 FROM mdm_catalog WHERE page='partners' AND state='APPROVED' AND deleted_at IS NULL AND COALESCE(json_extract(details,'$.gstin'),'')<>''
 GROUP BY company_id,code,json_extract(details,'$.gstin') ON CONFLICT DO NOTHING;
INSERT INTO wf_definitions(id,created_at,updated_at,created_by,updated_by,chain,revision,active,steps)
VALUES ('MDM_PARTNER_CHANGE:1','2026-12-30','2026-12-30','migration','migration','MDM_PARTNER_CHANGE',1,1,'[{"code":"FIN","role":"ACCMGR","label":"Accounts Manager"},{"code":"CFO","role":"CFO","label":"Finance Head","when":{"field":"bank","equals":true},"reason":"No change of the bank account"}]') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/admin/partners/statutory',group_name,group_order,'Partner tax and bank','mdm.partner.edit',icon,flag,1,16,'2026-12-30','2026-12-30','migration','migration' FROM ui_navigation_entries WHERE id='/admin/partners' ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/admin/partners/changes',group_name,group_order,'Partner changes','mdm.partner.edit',icon,flag,1,17,'2026-12-30','2026-12-30','migration','migration' FROM ui_navigation_entries WHERE id='/admin/partners' ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/admin/partners/settings',group_name,group_order,'Partner options','mdm.partner.edit',icon,flag,0,18,'2026-12-30','2026-12-30','migration','migration' FROM ui_navigation_entries WHERE id='/admin/partners' ON CONFLICT DO NOTHING;
