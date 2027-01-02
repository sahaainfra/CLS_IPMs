-- ERP-169. Retention, deposits and withheld money on both sides. The figures stand in Client
-- billing and in Subcontracts; this page reads them, so only its place in the menu is new.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/finance/retention','Accounts',11,'Retention and deposits','fin.retention.view','folder','ff.fin.p2328',1,45,'2027-01-05','2027-01-05','migration','migration') ON CONFLICT DO NOTHING;
