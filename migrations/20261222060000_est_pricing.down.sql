-- Preserve commercial history and additive columns on rollback.
UPDATE ui_navigation_entries SET position=19,label='Rate library',permission='est.rate.view',flag='ff.est.register' WHERE id='/est/rates';
DELETE FROM wf_definitions WHERE id IN ('RA_PM:1','RA_DIR:1','RA_COMMGR:1') AND NOT EXISTS (SELECT 1 FROM wf_instances w WHERE w.definition_id=wf_definitions.id);
