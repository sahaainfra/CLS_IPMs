-- The register of the company's papers. A change is a new revision through the approval protocol.
-- Rows without a company are the first revision that every company starts with.
CREATE TABLE IF NOT EXISTS qa_formats (
 id TEXT PRIMARY KEY, company_id TEXT REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 module TEXT NOT NULL, format_no TEXT NOT NULL, title TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>=0),
 revised_on TEXT NOT NULL, orientation TEXT NOT NULL DEFAULT 'portrait' CHECK(orientation IN ('portrait','landscape')),
 layout_json TEXT NOT NULL DEFAULT '{}', copy_marks TEXT NOT NULL DEFAULT '[]',
 approved_by TEXT, reason TEXT, state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','ACTIVE','SUPERSEDED'))
);
CREATE INDEX IF NOT EXISTS qa_formats_company_id_idx ON qa_formats(company_id,format_no);
CREATE UNIQUE INDEX IF NOT EXISTS qa_formats_revision_idx ON qa_formats(coalesce(company_id,''),format_no,revision) WHERE deleted_at IS NULL;
-- A paper that was issued keeps the revision it was first printed with.
CREATE TABLE IF NOT EXISTS core_paper_issues (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 doc_type TEXT NOT NULL, doc_id TEXT NOT NULL, doc_revision INTEGER NOT NULL DEFAULT 0, number TEXT NOT NULL,
 issued_on TEXT NOT NULL, format_id TEXT NOT NULL REFERENCES qa_formats(id), layout_json TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS core_paper_issues_doc_idx ON core_paper_issues(company_id,doc_type,doc_id,doc_revision) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS core_paper_issues_project_idx ON core_paper_issues(company_id,project_id);
CREATE INDEX IF NOT EXISTS core_paper_issues_format_id_idx ON core_paper_issues(format_id);
ALTER TABLE core_print_settings ADD COLUMN layout_json TEXT;
INSERT INTO qa_formats(id,module,format_no,title,revision,revised_on,orientation,copy_marks,reason,state,created_at,created_by,updated_at,updated_by) VALUES
('CLS/PUR/F-01:0','PUR','CLS/PUR/F-01','Purchase order',0,'2026-12-23','portrait','[]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration'),
('CLS/PUR/F-02:0','PUR','CLS/PUR/F-02','Hire order',0,'2026-12-23','portrait','[]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration'),
('CLS/PUR/F-03:0','PUR','CLS/PUR/F-03','Service order',0,'2026-12-23','portrait','[]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration'),
('CLS/PUR/F-04:0','PUR','CLS/PUR/F-04','Request for quotation',0,'2026-12-23','portrait','[]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration'),
('CLS/PUR/F-05:0','PUR','CLS/PUR/F-05','Comparative statement',0,'2026-12-23','landscape','[]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration'),
('CLS/SUB/F-01:0','SUB','CLS/SUB/F-01','Work order',0,'2026-12-23','portrait','[]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration'),
('CLS/SUB/F-02:0','SUB','CLS/SUB/F-02','Measurement sheet',0,'2026-12-23','landscape','[]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration'),
('CLS/SUB/F-03:0','SUB','CLS/SUB/F-03','Subcontractor RA bill',0,'2026-12-23','landscape','[]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration'),
('CLS/SUB/F-04:0','SUB','CLS/SUB/F-04','Completion certificate',0,'2026-12-23','portrait','[]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration'),
('CLS/SUB/F-05:0','SUB','CLS/SUB/F-05','Debit note to subcontractor',0,'2026-12-23','portrait','[]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration'),
('CLS/ADM/F-01:0','ADM','CLS/ADM/F-01','Letter',0,'2026-12-23','portrait','[]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration'),
('CLS/STR/F-01:0','STR','CLS/STR/F-01','Goods receipt note',0,'2026-12-23','portrait','[]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration'),
('CLS/STR/F-02:0','STR','CLS/STR/F-02','Delivery challan',0,'2026-12-23','portrait','["Original for consignee", "Duplicate for transporter", "Triplicate for consigner"]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration'),
('CLS/STR/F-03:0','STR','CLS/STR/F-03','Issue slip',0,'2026-12-23','portrait','[]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration'),
('CLS/STR/F-04:0','STR','CLS/STR/F-04','Return note',0,'2026-12-23','portrait','[]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration'),
('CLS/STR/F-05:0','STR','CLS/STR/F-05','Gate pass',0,'2026-12-23','portrait','[]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration'),
('CLS/BIL/F-30:0','BIL','CLS/BIL/F-30','Tax invoice',0,'2026-12-23','portrait','["Original for recipient", "Duplicate for supplier"]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration'),
('CLS/BIL/F-31:0','BIL','CLS/BIL/F-31','Credit note to client',0,'2026-12-23','portrait','[]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration'),
('CLS/BIL/F-32:0','BIL','CLS/BIL/F-32','Debit note to client',0,'2026-12-23','portrait','[]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration'),
('CLS/ACC/F-30:0','ACC','CLS/ACC/F-30','Payment voucher',0,'2026-12-23','portrait','[]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration'),
('CLS/ACC/F-31:0','ACC','CLS/ACC/F-31','Payment advice',0,'2026-12-23','portrait','[]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration'),
('CLS/ACC/F-32:0','ACC','CLS/ACC/F-32','Receipt voucher',0,'2026-12-23','portrait','[]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration'),
('CLS/ACC/F-33:0','ACC','CLS/ACC/F-33','Journal voucher',0,'2026-12-23','portrait','[]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration'),
('CLS/ACC/F-34:0','ACC','CLS/ACC/F-34','Debit note to vendor',0,'2026-12-23','portrait','[]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration')
ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.core.print_documents:default:*','ff.core.print_documents','default','*',0,'20261224400000_print_formats','2026-12-25','migration','2026-12-25','migration'),
('ff.core.print_documents:environment:development','ff.core.print_documents','environment','development',1,'20261224400000_print_formats','2026-12-25','migration','2026-12-25','migration'),
('ff.core.print_documents:environment:test','ff.core.print_documents','environment','test',1,'20261224400000_print_formats','2026-12-25','migration','2026-12-25','migration')
ON CONFLICT DO NOTHING;
-- The manager of the module, then the Director.
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('CORE_FORMAT_PROCMGR:1','CORE_FORMAT_PROCMGR',1,'[{"code":"PROCMGR","role":"PROCMGR","label":"Procurement Manager"},{"code":"DIR","role":"DIR","label":"Director"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('CORE_FORMAT_COMMGR:1','CORE_FORMAT_COMMGR',1,'[{"code":"COMMGR","role":"COMMGR","label":"Commercial Manager"},{"code":"DIR","role":"DIR","label":"Director"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('CORE_FORMAT_ACCMGR:1','CORE_FORMAT_ACCMGR',1,'[{"code":"ACCMGR","role":"ACCMGR","label":"Accounts Manager"},{"code":"DIR","role":"DIR","label":"Director"}]',1,'2026-12-25','migration','2026-12-25','migration'),
('CORE_FORMAT_HRMGR:1','CORE_FORMAT_HRMGR',1,'[{"code":"HRMGR","role":"HRMGR","label":"HR Manager"},{"code":"DIR","role":"DIR","label":"Director"}]',1,'2026-12-25','migration','2026-12-25','migration')
ON CONFLICT DO NOTHING;
