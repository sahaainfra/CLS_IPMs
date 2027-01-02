-- ERP-091: the Site work dashboard has its page. The older entry /site opens the
-- same dashboard and leaves the menu, so that the menu shows one entry.
UPDATE ui_navigation_entries SET menu=0,permission='site.workhome.view',flag='ff.site.p1902',label='Site work dashboard',updated_at='2027-01-06',updated_by='migration' WHERE id='/site';
