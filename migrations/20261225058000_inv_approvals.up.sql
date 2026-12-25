-- ERP-058: approvals of every Stores paper, the day of the Storekeeper, and
-- whether a change was made on the web or on a phone.
-- Rows of before this migration do not know it.
ALTER TABLE core_audit ADD COLUMN channel TEXT CHECK(channel IS NULL OR channel IN ('WEB','PHONE'));
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.inv.p1609:default:*','ff.inv.p1609','default','*',0,'20261225058000_inv_approvals','2026-12-25','migration','2026-12-25','migration'),
('ff.inv.p1609:environment:development','ff.inv.p1609','environment','development',1,'20261225058000_inv_approvals','2026-12-25','migration','2026-12-25','migration'),
('ff.inv.p1609:environment:test','ff.inv.p1609','environment','test',1,'20261225058000_inv_approvals','2026-12-25','migration','2026-12-25','migration')
ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/inv/my-day','Stores',14,'Stores day','inv.home.view','folder','ff.inv.p1609',1,29,'2026-12-25','2026-12-25','migration','migration'),
('/inv/approvals','Stores',14,'Stores approvals','inv.home.view','folder','ff.inv.p1609',1,30,'2026-12-25','2026-12-25','migration','migration'),
('/inv/approval-rules','Stores',14,'Approval rules','inv.home.view','folder','ff.inv.p1609',0,30,'2026-12-25','2026-12-25','migration','migration')
ON CONFLICT DO NOTHING;
-- The paper of a stock adjustment.
INSERT INTO qa_formats(id,module,format_no,title,revision,revised_on,orientation,copy_marks,reason,state,created_at,created_by,updated_at,updated_by) VALUES
('CLS/STR/F-06:0','STR','CLS/STR/F-06','Stock adjustment',0,'2026-12-25','portrait','[]','First layout','ACTIVE','2026-12-25','migration','2026-12-25','migration')
ON CONFLICT DO NOTHING;
