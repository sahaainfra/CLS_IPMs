-- ERP-131: the Client billing dashboard is the first page of its menu, and the QS
-- dashboard has a page and a flag of its own. The older entry /billing stays hidden
-- since ERP-130, so the menu shows one entry.
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.bill.p2236:default:*','ff.bill.p2236','default','*',0,'20270102213100_bill_dashboards','2027-01-02','migration','2027-01-02','migration'),
('ff.bill.p2236:environment:development','ff.bill.p2236','environment','development',1,'20270102213100_bill_dashboards','2027-01-02','migration','2027-01-02','migration'),
('ff.bill.p2236:environment:test','ff.bill.p2236','environment','test',1,'20270102213100_bill_dashboards','2027-01-02','migration','2027-01-02','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/bill/qs','Client billing',10,'QS dashboard','bill.qs.view','erp.group.commercial','ff.bill.p2236',1,31,'2027-01-02','2027-01-02','migration','migration') ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET position=30,updated_at='2027-01-02',updated_by='migration' WHERE id='/bill/home';
