ALTER TABLE rmc_batches ADD COLUMN material_milli INTEGER CHECK(material_milli>0);
ALTER TABLE rmc_batches ADD COLUMN cost_paise INTEGER CHECK(cost_paise>=0);
UPDATE ui_navigation_entries SET id='/rmc/home',label='Plant home',permission='rmc.register.view',flag='ff.rmc.p2002' WHERE id='/batching';
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/rmc/batches','Batching Plant',16,'Batches','rmc.register.view','folder','ff.rmc.p2002',0,24,'2026-12-21','2026-12-21','migration','migration'),
('/rmc/requisitions','Batching Plant',16,'Concrete requests','rmc.register.view','folder','ff.rmc.p2002',0,25,'2026-12-21','2026-12-21','migration','migration'),
('/rmc/delivery-tickets','Batching Plant',16,'Delivery tickets','rmc.register.view','folder','ff.rmc.p2002',0,26,'2026-12-21','2026-12-21','migration','migration'),
('/rmc/consumption','Batching Plant',16,'Material consumption','rmc.register.view','folder','ff.rmc.p2002',0,27,'2026-12-21','2026-12-21','migration','migration')
ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
SELECT 'ff.rmc.p2002:'||scope||':'||target,'ff.rmc.p2002',scope,target,enabled,'20261221110000_rmc_home','2026-12-21','migration','2026-12-21','migration'
FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
WHERE true ON CONFLICT DO NOTHING;
