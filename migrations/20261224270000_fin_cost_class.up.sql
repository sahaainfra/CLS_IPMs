-- Every report reads the class of a cost head from this one field.
ALTER TABLE fin_cost_heads ADD COLUMN cost_class TEXT CHECK(cost_class IN ('DIRECT','SITE_OVERHEAD','HEAD_OFFICE'));
UPDATE fin_cost_heads SET cost_class=CASE substr(code,1,1) WHEN '5' THEN 'SITE_OVERHEAD' WHEN '6' THEN 'HEAD_OFFICE' ELSE 'DIRECT' END
 WHERE cost_class IS NULL AND (code IN ('1','2','3','4','5','6') OR substr(code,2,1)='.');
-- The site overhead heads named by the owner, for a company that has its chart already.
INSERT INTO fin_cost_heads(id,company_id,created_at,created_by,updated_at,updated_by,code,name,parent_id,cost_class)
SELECT h.company_id||':cost-head:'||n.code,h.company_id,'2026-12-24','migration','2026-12-24','migration',n.code,n.name,h.id,'SITE_OVERHEAD'
FROM fin_cost_heads h JOIN (
 SELECT '5.4' AS code,'Security' AS name UNION ALL SELECT '5.5','Safety' UNION ALL SELECT '5.6','Quality testing'
 UNION ALL SELECT '5.7','Staff vehicles' UNION ALL SELECT '5.8','Liaison and business development'
 UNION ALL SELECT '5.9','Bank guarantee and insurance' UNION ALL SELECT '5.10','Phone, internet and other'
 UNION ALL SELECT '5.11','Closing costs'
) n ON 1=1
WHERE h.code='5' AND h.deleted_at IS NULL
AND NOT EXISTS(SELECT 1 FROM fin_cost_heads x WHERE x.company_id=h.company_id AND x.code=n.code AND x.deleted_at IS NULL);
