-- The section number under the Income-tax Act, 2025 beside the number of the Act of 1961.
ALTER TABLE mdm_tds_sections ADD COLUMN section_code_2025 TEXT;
-- The payment term a contract follows, by its code in mdm_payment_terms.
ALTER TABLE proj_contracts ADD COLUMN payment_term TEXT;
