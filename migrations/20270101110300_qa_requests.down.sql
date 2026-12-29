DELETE FROM ui_navigation_entries WHERE id='/qa/inspection-requests/new' AND created_by='migration';
DROP INDEX IF EXISTS qa_inspection_requests_finalized_idx;
DROP INDEX IF EXISTS qa_inspection_requests_issued_idx;
DROP TABLE IF EXISTS qa_request_comments;
DROP TABLE IF EXISTS qa_request_quantities;
DROP INDEX IF EXISTS qa_inspection_requests_draft_key;
ALTER TABLE qa_inspection_requests DROP COLUMN issued_zone;
ALTER TABLE qa_inspection_requests DROP COLUMN elements_json;
