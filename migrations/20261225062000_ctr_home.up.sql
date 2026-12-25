-- The Subcontracts placeholder in the menu becomes the module's own dashboard.
UPDATE ui_navigation_entries SET id='/ctr/sub',group_name='Subcontracts',group_order=14,label='Subcontracts dashboard',permission='ctr.subhome.view',flag='ff.ctr.p1702',icon='folder',position=230,
 updated_at='2026-12-25',updated_by='migration' WHERE id='/contracts';
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/ctr/sub/budget','Subcontracts',14,'Budget and work orders','ctr.subhome.view','folder','ff.ctr.p1702',1,231,'2026-12-25','2026-12-25','migration','migration')
ON CONFLICT DO NOTHING;
