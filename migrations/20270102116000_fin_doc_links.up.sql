-- The chain of the papers (Step 23, ERP-160). One row says that `to` came out of `from`: an order and its receipt, a bill
-- and its payment, a paper and its journal. Written by src/server/modules/fin/docLinks.js only, from the rows that the
-- modules save. `amount_paise` is how much of the earlier paper the later one takes, `whole` says that it closes the
-- earlier paper whatever the two amounts are, and `source_table` with `source_id` is the row the link was read from.
CREATE TABLE IF NOT EXISTS fin_doc_links (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 kind TEXT NOT NULL DEFAULT 'CHAIN' CHECK(kind IN ('CHAIN','JOURNAL')),
 from_type TEXT NOT NULL, from_id TEXT NOT NULL, to_type TEXT NOT NULL, to_id TEXT NOT NULL,
 amount_paise INTEGER,
 whole INTEGER NOT NULL DEFAULT 0 CHECK(whole IN (0,1)),
 note TEXT CHECK(note IS NULL OR note IN ('LATE_ORDER')),
 source_table TEXT NOT NULL, source_id TEXT NOT NULL,
 CHECK(from_type<>to_type OR from_id<>to_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS fin_doc_links_source_key ON fin_doc_links(company_id,source_table,source_id,from_id,to_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS fin_doc_links_from ON fin_doc_links(company_id,from_id);
CREATE INDEX IF NOT EXISTS fin_doc_links_to ON fin_doc_links(company_id,to_id);
CREATE INDEX IF NOT EXISTS fin_doc_links_project ON fin_doc_links(project_id);
-- The edit log is only added to. Where a change came from: the address and the device of the person.
ALTER TABLE core_audit ADD COLUMN ip TEXT;
ALTER TABLE core_audit ADD COLUMN device TEXT;
CREATE TRIGGER IF NOT EXISTS core_audit_no_update BEFORE UPDATE ON core_audit BEGIN SELECT RAISE(ABORT,'The edit log is never changed'); END;
CREATE TRIGGER IF NOT EXISTS core_audit_no_delete BEFORE DELETE ON core_audit BEGIN SELECT RAISE(ABORT,'The edit log is never changed'); END;
CREATE TRIGGER IF NOT EXISTS core_audit_chain_no_update BEFORE UPDATE ON core_audit_chain BEGIN SELECT RAISE(ABORT,'The edit log is never changed'); END;
CREATE TRIGGER IF NOT EXISTS core_audit_chain_no_delete BEFORE DELETE ON core_audit_chain BEGIN SELECT RAISE(ABORT,'The edit log is never changed'); END;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/finance/trace','Accounts',11,'Where this money went','fin.trace.view','folder','ff.fin.p2319',0,30,'2027-01-02','2027-01-02','migration','migration') ON CONFLICT DO NOTHING;
