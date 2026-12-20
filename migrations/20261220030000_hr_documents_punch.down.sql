DROP TABLE IF EXISTS hr_punch_evidence;
DROP TABLE IF EXISTS hr_site_fences;
DROP TABLE IF EXISTS hr_employee_documents;
DELETE FROM core_photo_purposes WHERE id='ATTENDANCE' AND NOT EXISTS (SELECT 1 FROM core_file_meta WHERE purpose='ATTENDANCE');
