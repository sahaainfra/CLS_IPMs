ALTER TABLE hr_employee_documents DROP COLUMN bank_last4;
DELETE FROM core_feature_flags WHERE origin='20261220051400_pay_bank';
