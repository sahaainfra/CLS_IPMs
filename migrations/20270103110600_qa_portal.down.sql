ALTER TABLE qa_inspection_requests DROP COLUMN consultant_distance_m;
ALTER TABLE qa_inspection_requests DROP COLUMN consultant_organisation;
ALTER TABLE qa_inspection_requests DROP COLUMN consultant_designation;
DROP TABLE IF EXISTS qa_day_orders;
DROP TABLE IF EXISTS qa_handovers;
-- A delegation for one project would count for every project without this column.
UPDATE wf_delegations SET deleted_at=updated_at WHERE place IS NOT NULL AND deleted_at IS NULL;
ALTER TABLE wf_delegations DROP COLUMN place;
