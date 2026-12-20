INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
VALUES('ff.ui.p0311:default:*','ff.ui.p0311','default','*',0,'20261220050000_ui_my_day','2026-12-20','migration','2026-12-20','migration') ON CONFLICT(flag,scope,target) DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
VALUES('ff.ui.p0311:environment:development','ff.ui.p0311','environment','development',1,'20261220050000_ui_my_day','2026-12-20','migration','2026-12-20','migration') ON CONFLICT(flag,scope,target) DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
VALUES('ff.ui.p0311:environment:test','ff.ui.p0311','environment','test',1,'20261220050000_ui_my_day','2026-12-20','migration','2026-12-20','migration') ON CONFLICT(flag,scope,target) DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,created_by,updated_at,updated_by)
VALUES('/my-day','My Work',1,'My Day','ui.home.view','work','ff.ui.p0311',0,7,'2026-12-20','migration','2026-12-20','migration') ON CONFLICT(id) DO NOTHING;
