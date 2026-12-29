-- ERP-079: the page of the subcontract reports.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/sub-reports',group_name,group_order,'Subcontract reports','ctr.subreport.view','folder','ff.ctr.p1718',1,55,'2026-12-29','2026-12-29','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub' ON CONFLICT DO NOTHING;
