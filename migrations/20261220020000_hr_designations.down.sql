DROP TABLE IF EXISTS hr_designation_history;
DROP INDEX IF EXISTS iam_profile_designation;
ALTER TABLE iam_profiles DROP COLUMN designation_id;
