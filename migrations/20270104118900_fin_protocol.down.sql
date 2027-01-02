DELETE FROM ui_navigation_entries WHERE id='/finance/settings/protocol' AND created_by='migration';
DELETE FROM wf_definitions WHERE id IN ('FIN_IMPREST:1','FIN_CLIENT_CREDIT:1','FIN_WRITE_OFF:1','FIN_REVENUE:1','FIN_PERIOD_CLOSE:1','FIN_PERIOD_REOPEN:1','FIN_BANK_LETTER:1') AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_instances i WHERE i.definition_id=wf_definitions.id);
-- Without its column such a stand-in would count for every paper.
UPDATE wf_delegations SET deleted_at=updated_at WHERE doc_type IS NOT NULL AND deleted_at IS NULL;
ALTER TABLE wf_delegations DROP COLUMN doc_type;
DROP TABLE IF EXISTS fin_sod_acceptances;
DROP TABLE IF EXISTS fin_protocol_limits;
