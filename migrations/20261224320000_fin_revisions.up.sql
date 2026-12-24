-- Every approved change of a finance master is a revision: its number and first day, and the time of the approval.
ALTER TABLE fin_changes ADD COLUMN effective_from TEXT;
ALTER TABLE fin_changes ADD COLUMN approved_at TEXT;
ALTER TABLE fin_change_items ADD COLUMN rev_no INTEGER CHECK(rev_no>=0);
ALTER TABLE fin_change_items ADD COLUMN effective_from TEXT;
UPDATE fin_changes SET approved_at=updated_at,effective_from=substr(updated_at,1,10) WHERE state='APPROVED';
-- An account and its dimension rules are one record. A record made by a request starts at Rev 0, one from the template had Rev 0 before it.
WITH steps AS (
 SELECT i.id,i.change_id,i.company_id,CASE WHEN i.kind='DIMENSIONS' THEN 'ACCOUNT' ELSE i.kind END AS master,i.record_key,i.action,i.kind,
 COALESCE(CASE WHEN i.kind IN ('TDS_SECTION','TDS_FORM','GST_SETTING') THEN json_extract(i.new_values,'$.effectiveFrom') END,c.effective_from) AS day,c.approved_at,c.reference
 FROM fin_change_items i JOIN fin_changes c ON c.id=i.change_id WHERE c.state='APPROVED' AND i.deleted_at IS NULL AND c.deleted_at IS NULL AND i.kind<>'EXCHANGE_RATE'
), numbered AS (
 SELECT id,day,DENSE_RANK() OVER (PARTITION BY company_id,master,record_key ORDER BY approved_at,reference)
 -MAX(CASE WHEN action='CREATE' AND kind=master THEN 1 ELSE 0 END) OVER (PARTITION BY company_id,master,record_key) AS n FROM steps
)
UPDATE fin_change_items SET rev_no=(SELECT n FROM numbered WHERE numbered.id=fin_change_items.id),effective_from=(SELECT day FROM numbered WHERE numbered.id=fin_change_items.id)
WHERE id IN (SELECT id FROM numbered);
