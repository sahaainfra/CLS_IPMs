-- The Finance placeholder in the menu becomes the finance set-up home.
UPDATE ui_navigation_entries SET id='/finance/setup',label='Finance set-up',permission='fin.coa.view',flag='ff.mdm.p0605',icon='settings',
 updated_at='2026-12-24',updated_by='migration' WHERE id='/finance';
