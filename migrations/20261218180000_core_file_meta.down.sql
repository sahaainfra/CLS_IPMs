DELETE FROM core_feature_flags WHERE origin='20261218180000_core_file_meta';
DROP INDEX IF EXISTS core_audit_record;
DROP TABLE IF EXISTS core_audit_chain;
DROP TABLE IF EXISTS core_file_uploads;
DROP TABLE IF EXISTS core_record_files;
DROP TABLE IF EXISTS core_file_meta;
DROP TABLE IF EXISTS core_files;
DROP TABLE IF EXISTS core_photo_purposes;
