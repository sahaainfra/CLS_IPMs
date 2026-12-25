DELETE FROM ui_navigation_entries WHERE id='/ctr/sub/budget';
UPDATE ui_navigation_entries SET id='/contracts',group_name='Contracts and Billing',group_order=10,label='Subcontracts',permission='ctr.contract.create',flag='ff.ui.p0307',icon='folder',position=16,
 updated_at='2026-12-19',updated_by='migration' WHERE id='/ctr/sub';
