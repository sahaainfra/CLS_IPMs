DELETE FROM wf_definitions WHERE id='BILL_TERMS:1' AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_instances i WHERE i.definition_id=wf_definitions.id);
DROP INDEX IF EXISTS bill_contract_terms_force_key;
DROP INDEX IF EXISTS bill_contract_terms_open_key;
DROP INDEX IF EXISTS bill_bills_terms_id_idx;
ALTER TABLE bill_bills DROP COLUMN terms_id;
ALTER TABLE bill_term_clauses DROP COLUMN control_key;
ALTER TABLE bill_term_clauses DROP COLUMN prompt;
