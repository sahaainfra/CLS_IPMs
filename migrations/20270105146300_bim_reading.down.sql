-- A version that waited for its reading goes back to the check by a person.
UPDATE bim_model_versions SET state='CHECK',state_reason=NULL WHERE state IN ('CONVERTING','FAILED');
DROP TABLE IF EXISTS bim_version_reports;
DROP TABLE IF EXISTS bim_elements;
DROP TABLE IF EXISTS bim_jobs;
