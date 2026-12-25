DELETE FROM core_revision_reasons WHERE code IN ('DATE_CHANGE','TERMS_CHANGE') AND created_by='migration'
 AND NOT EXISTS (SELECT 1 FROM core_revisions r WHERE r.company_id=core_revision_reasons.company_id AND r.reason_type=core_revision_reasons.code);
DROP TABLE proc_order_revisions;
