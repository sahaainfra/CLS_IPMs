-- The Stores placeholder in the menu becomes the module's own home.
UPDATE ui_navigation_entries SET id='/inv',label='Stores',permission='inv.home.view',flag='ff.inv.p1601',icon='folder',
 updated_at='2026-12-25',updated_by='migration' WHERE id='/inventory';
