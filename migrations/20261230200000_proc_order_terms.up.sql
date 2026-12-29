-- ERP-241: the clause library, the templates by order type, the terms of each order,
-- the exceptions of a quotation and the vendor's own page with the acceptance.
CREATE TABLE proc_tc_versions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 library_no INTEGER NOT NULL CHECK(library_no>0), reason TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK(state IN ('SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED')),
 approved_on TEXT
);
CREATE UNIQUE INDEX proc_tc_versions_company_id_open_key ON proc_tc_versions(company_id) WHERE state IN ('SUBMITTED','RETURNED') AND deleted_at IS NULL;
CREATE UNIQUE INDEX proc_tc_versions_company_id_library_no_key ON proc_tc_versions(company_id,library_no) WHERE state='APPROVED' AND deleted_at IS NULL;
-- One row for each revision of a clause. A revision in use is never edited.
CREATE TABLE proc_tc_clauses (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 version_id TEXT NOT NULL REFERENCES proc_tc_versions(id), code TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0),
 category TEXT NOT NULL, title TEXT NOT NULL, text TEXT NOT NULL, text_te TEXT,
 mandatory INTEGER NOT NULL DEFAULT 0 CHECK(mandatory IN (0,1)), applies_to TEXT NOT NULL,
 retire INTEGER NOT NULL DEFAULT 0 CHECK(retire IN (0,1)),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','ACTIVE','RETIRED'))
);
CREATE INDEX proc_tc_clauses_company_id_code_idx ON proc_tc_clauses(company_id,code,revision);
CREATE INDEX proc_tc_clauses_version_id_idx ON proc_tc_clauses(version_id);
CREATE UNIQUE INDEX proc_tc_clauses_active_key ON proc_tc_clauses(company_id,code) WHERE state='ACTIVE' AND deleted_at IS NULL;
-- A set of clauses for an order type and an item group, of the company or of one project,
-- with the values that a new order starts with.
CREATE TABLE proc_tc_templates (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 version_id TEXT NOT NULL REFERENCES proc_tc_versions(id), revision INTEGER NOT NULL CHECK(revision>0), base_id TEXT REFERENCES proc_tc_templates(id),
 name TEXT NOT NULL, order_type TEXT NOT NULL, item_group TEXT NOT NULL,
 ld_week_bp INTEGER CHECK(ld_week_bp BETWEEN 0 AND 10000), ld_cap_bp INTEGER CHECK(ld_cap_bp BETWEEN 0 AND 10000),
 warranty_months INTEGER CHECK(warranty_months BETWEEN 0 AND 600),
 retire INTEGER NOT NULL DEFAULT 0 CHECK(retire IN (0,1)),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','ACTIVE','RETIRED')),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX proc_tc_templates_company_id_project_id_idx ON proc_tc_templates(company_id,project_id);
CREATE INDEX proc_tc_templates_project_id_idx ON proc_tc_templates(project_id);
CREATE INDEX proc_tc_templates_version_id_idx ON proc_tc_templates(version_id);
CREATE INDEX proc_tc_templates_base_id_idx ON proc_tc_templates(base_id);
CREATE UNIQUE INDEX proc_tc_templates_active_key ON proc_tc_templates(company_id,order_type,item_group,coalesce(project_id,'')) WHERE state='ACTIVE' AND deleted_at IS NULL;
CREATE TABLE proc_tc_template_clauses (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 template_id TEXT NOT NULL REFERENCES proc_tc_templates(id), clause_code TEXT NOT NULL,
 position INTEGER NOT NULL, starts_on INTEGER NOT NULL DEFAULT 1 CHECK(starts_on IN (0,1))
);
CREATE INDEX proc_tc_template_clauses_company_id_idx ON proc_tc_template_clauses(company_id);
CREATE UNIQUE INDEX proc_tc_template_clauses_template_id_clause_code_key ON proc_tc_template_clauses(template_id,clause_code) WHERE deleted_at IS NULL;
-- The terms of an order as they are printed. Amendment 0 is the order itself.
CREATE TABLE proc_po_tc (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 order_id TEXT NOT NULL REFERENCES proc_orders(id), amendment_no INTEGER NOT NULL DEFAULT 0 CHECK(amendment_no>=0),
 revision_id TEXT REFERENCES proc_order_revisions(id), clause_id TEXT REFERENCES proc_tc_clauses(id),
 clause_code TEXT NOT NULL, clause_revision INTEGER, category TEXT NOT NULL, title TEXT NOT NULL, position INTEGER NOT NULL,
 mandatory INTEGER NOT NULL DEFAULT 0 CHECK(mandatory IN (0,1)), included INTEGER NOT NULL DEFAULT 1 CHECK(included IN (0,1)),
 source TEXT NOT NULL CHECK(source IN ('TEMPLATE','ADDED','OWN')), edited INTEGER NOT NULL DEFAULT 0 CHECK(edited IN (0,1)),
 reason TEXT, text TEXT NOT NULL, printed TEXT NOT NULL, standard TEXT,
 deviation TEXT CHECK(deviation IN ('OWN','EDITED','VALUE')),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX proc_po_tc_company_id_project_id_idx ON proc_po_tc(company_id,project_id);
CREATE INDEX proc_po_tc_project_id_idx ON proc_po_tc(project_id);
CREATE INDEX proc_po_tc_revision_id_idx ON proc_po_tc(revision_id);
CREATE INDEX proc_po_tc_clause_id_idx ON proc_po_tc(clause_id);
CREATE INDEX proc_po_tc_order_id_idx ON proc_po_tc(order_id,amendment_no);
CREATE UNIQUE INDEX proc_po_tc_clause_key ON proc_po_tc(order_id,coalesce(revision_id,''),clause_code) WHERE deleted_at IS NULL;
-- What a vendor does not accept as written, in the vendor's words.
CREATE TABLE proc_quote_tc_exceptions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 quote_id TEXT NOT NULL REFERENCES proc_quotes(id), clause_code TEXT NOT NULL, words TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX proc_quote_tc_exceptions_company_id_project_id_idx ON proc_quote_tc_exceptions(company_id,project_id);
CREATE INDEX proc_quote_tc_exceptions_project_id_idx ON proc_quote_tc_exceptions(project_id);
CREATE UNIQUE INDEX proc_quote_tc_exceptions_quote_id_clause_code_key ON proc_quote_tc_exceptions(quote_id,clause_code) WHERE deleted_at IS NULL;
-- The page that only the vendor opens. The address is kept as a digest.
CREATE TABLE proc_vendor_links (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 order_id TEXT NOT NULL REFERENCES proc_orders(id), vendor_id TEXT NOT NULL REFERENCES mdm_catalog(id), token_check TEXT NOT NULL,
 amendment_no INTEGER NOT NULL DEFAULT 0, terms_sha256 TEXT NOT NULL, sent_to TEXT, sent_at TEXT NOT NULL, opened_at TEXT, ended_at TEXT,
 accepted_at TEXT, accepted_name TEXT, accepted_ip TEXT, acknowledged_at TEXT, acknowledged_ip TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX proc_vendor_links_company_id_project_id_idx ON proc_vendor_links(company_id,project_id);
CREATE INDEX proc_vendor_links_project_id_idx ON proc_vendor_links(project_id);
CREATE INDEX proc_vendor_links_order_id_idx ON proc_vendor_links(order_id);
CREATE INDEX proc_vendor_links_vendor_id_idx ON proc_vendor_links(vendor_id);
CREATE UNIQUE INDEX proc_vendor_links_token_check_key ON proc_vendor_links(token_check);
-- The values that the clauses read stand on the head of the order.
ALTER TABLE proc_orders ADD COLUMN tc_template_id TEXT REFERENCES proc_tc_templates(id);
ALTER TABLE proc_orders ADD COLUMN tc_library_no INTEGER;
ALTER TABLE proc_orders ADD COLUMN ld_week_bp INTEGER CHECK(ld_week_bp BETWEEN 0 AND 10000);
ALTER TABLE proc_orders ADD COLUMN ld_cap_bp INTEGER CHECK(ld_cap_bp BETWEEN 0 AND 10000);
ALTER TABLE proc_orders ADD COLUMN warranty_months INTEGER CHECK(warranty_months BETWEEN 0 AND 600);
CREATE INDEX proc_orders_tc_template_id_idx ON proc_orders(tc_template_id);
ALTER TABLE proc_rfqs ADD COLUMN tc_template_id TEXT REFERENCES proc_tc_templates(id);
ALTER TABLE proc_rfqs ADD COLUMN terms_json TEXT;
CREATE INDEX proc_rfqs_tc_template_id_idx ON proc_rfqs(tc_template_id);
-- A change of the terms adds the Project Director, a change of payment or disputes the Director.
-- Papers on their way keep the steps they started with.
UPDATE wf_definitions SET active=0 WHERE id IN ('PROC_ORDER:1','PROC_RELEASE:1') AND created_by='migration' AND active=1;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('PROC_ORDER:2','PROC_ORDER',2,'[{"code":"PROCMGR","role":"PROCMGR","label":"Procurement Manager","when":{"field":"makerRole","except":"PROCMGR"},"reason":"maker is the Procurement Manager"},{"code":"PM","role":"PM","label":"Project Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance"},{"code":"PD","role":"PD","label":"Project Director","when":{"any":[{"field":"amount","min":250000000},{"field":"termsDeviation","equals":true}]},"reason":"Below ₹25 lakh"},{"code":"DIR","role":"DIR","label":"Director","when":{"any":[{"field":"amount","min":5000000000},{"field":"termCategories","op":"some","value":["PAYMENT","DISPUTES"]}]},"reason":"Below ₹5 crore"}]',0,'2026-12-30','migration','2026-12-30','migration'),
('PROC_RELEASE:2','PROC_RELEASE',2,'[{"code":"PROCMGR","role":"PROCMGR","label":"Procurement Manager","when":{"field":"makerRole","except":"PROCMGR"},"reason":"maker is the Procurement Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance"},{"code":"PD","role":"PD","label":"Project Director","when":{"field":"termsDeviation","equals":true},"reason":"All terms standard"},{"code":"DIR","role":"DIR","label":"Director","when":{"field":"termCategories","op":"some","value":["PAYMENT","DISPUTES"]},"reason":"Payment and disputes clauses standard"}]',0,'2026-12-30','migration','2026-12-30','migration'),
('PROC_TC_LIBRARY:1','PROC_TC_LIBRARY',1,'[{"code":"CFO","role":"CFO","label":"CFO"},{"code":"DIR","role":"DIR","label":"Director","when":{"field":"termCategories","op":"some","value":["PAYMENT","DISPUTES"]},"reason":"Payment and disputes clauses not changed"}]',1,'2026-12-30','migration','2026-12-30','migration')
ON CONFLICT DO NOTHING;
UPDATE wf_definitions SET active=1 WHERE id IN ('PROC_ORDER:2','PROC_RELEASE:2') AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_definitions d WHERE d.chain=wf_definitions.chain AND d.active=1);
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.proc.p1513:default:*','ff.proc.p1513','default','*',0,'20261230200000_proc_order_terms','2026-12-30','migration','2026-12-30','migration'),
('ff.proc.p1513:environment:development','ff.proc.p1513','environment','development',1,'20261230200000_proc_order_terms','2026-12-30','migration','2026-12-30','migration'),
('ff.proc.p1513:environment:test','ff.proc.p1513','environment','test',1,'20261230200000_proc_order_terms','2026-12-30','migration','2026-12-30','migration')
ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/proc/terms','Procurement',13,'Terms and conditions library','proc.terms.view','folder','ff.proc.p1513',1,32,'2026-12-30','2026-12-30','migration','migration')
ON CONFLICT DO NOTHING;
