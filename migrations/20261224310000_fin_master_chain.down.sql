-- Version 2 stays in the register, because requests may stand on it.
UPDATE wf_definitions SET active=0 WHERE id='FIN_MASTER:2' AND created_by='migration' AND active=1;
UPDATE wf_definitions SET active=1 WHERE id='FIN_MASTER:1' AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_definitions d WHERE d.chain='FIN_MASTER' AND d.active=1);
