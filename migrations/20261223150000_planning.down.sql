-- Keep planning documents, dependencies, approvals and attachments.
DELETE FROM core_feature_flags WHERE origin='20261223150000_planning' AND updated_by='migration';
DELETE FROM ui_navigation_entries WHERE flag='ff.plan.p1301' AND menu=0 AND created_by='migration';
UPDATE ui_navigation_entries SET id='/planning',label='Planning',permission='plan.schedule.create',flag='ff.ui.p0307',icon='calendar' WHERE id='/plan/home';
