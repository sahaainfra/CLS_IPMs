DELETE FROM ui_navigation_entries WHERE id='/hr/cover' AND flag='ff.hr.p0702';
DELETE FROM core_feature_flags WHERE origin='20261220050600_leave_cover';
DROP TABLE IF EXISTS hr_cover_items;
DROP TABLE IF EXISTS hr_covers;
ALTER TABLE wf_delegations DROP COLUMN cover_id;
ALTER TABLE wf_delegations DROP COLUMN instance_id;
