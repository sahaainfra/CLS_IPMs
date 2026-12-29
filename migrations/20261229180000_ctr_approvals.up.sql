-- ERP-077: the pages of who checks and approves each subcontract paper, and
-- the day of the Site Engineer and the Quantity Surveyor.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/my-day',group_name,group_order,'Subcontracts day','ctr.subhome.view','folder','ff.ctr.p1716',1,50,'2026-12-29','2026-12-29','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/sub-approvals',group_name,group_order,'Subcontract approvals','ctr.approval.view','folder','ff.ctr.p1716',1,51,'2026-12-29','2026-12-29','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/approval-rules',group_name,group_order,'Approval rules','ctr.approval.view','folder','ff.ctr.p1716',0,52,'2026-12-29','2026-12-29','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
