-- Stock in the books (Step 23, ERP-178): one page that reads Stores, Client billing and the journal. No table of its own.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/finance/stock','Accounts',11,'Stock in the books','fin.stock.view','folder','ff.fin.p2337',1,29,'2027-01-05','2027-01-05','migration','migration') ON CONFLICT DO NOTHING;
