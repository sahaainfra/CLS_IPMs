-- A new version of the finance master chain: the check is named, and the skipped step says why. Requests on the way keep version 1.
UPDATE wf_definitions SET active=0 WHERE id='FIN_MASTER:1' AND created_by='migration' AND active=1;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('FIN_MASTER:2','FIN_MASTER',2,'[{"code":"ACCMGR","role":"ACCMGR","label":"Accounts Manager (Finance) check","when":{"field":"makerRole","except":"ACCMGR"},"reason":"maker is the Accounts Manager"},{"code":"CFO","role":"CFO","label":"CFO"}]',0,'2026-12-24','migration','2026-12-24','migration')
ON CONFLICT DO NOTHING;
UPDATE wf_definitions SET active=1 WHERE id='FIN_MASTER:2' AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_definitions d WHERE d.chain='FIN_MASTER' AND d.active=1);
