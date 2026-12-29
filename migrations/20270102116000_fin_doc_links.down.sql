DELETE FROM ui_navigation_entries WHERE id='/finance/trace';
DROP TRIGGER IF EXISTS core_audit_chain_no_delete;
DROP TRIGGER IF EXISTS core_audit_chain_no_update;
DROP TRIGGER IF EXISTS core_audit_no_delete;
DROP TRIGGER IF EXISTS core_audit_no_update;
ALTER TABLE core_audit DROP COLUMN device;
ALTER TABLE core_audit DROP COLUMN ip;
DROP TABLE IF EXISTS fin_doc_links;
