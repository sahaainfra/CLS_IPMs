INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
VALUES('ff.pay.pack59:default:*','ff.pay.pack59','default','*',0,'20261220051400_pay_bank','2026-12-20','migration','2026-12-20','migration') ON CONFLICT(flag,scope,target) DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
VALUES('ff.pay.pack59:environment:development','ff.pay.pack59','environment','development',1,'20261220051400_pay_bank','2026-12-20','migration','2026-12-20','migration') ON CONFLICT(flag,scope,target) DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
VALUES('ff.pay.pack59:environment:test','ff.pay.pack59','environment','test',1,'20261220051400_pay_bank','2026-12-20','migration','2026-12-20','migration') ON CONFLICT(flag,scope,target) DO NOTHING;
ALTER TABLE hr_employee_documents ADD COLUMN bank_last4 TEXT;
