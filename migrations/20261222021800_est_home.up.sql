INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
 SELECT 'ff.est.p0901:' || scope || ':' || target,'ff.est.p0901',scope,target,enabled,'20261222021800_est_home','2026-12-22','migration','2026-12-22','migration'
 FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
 WHERE true ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET id='/est/home',label='Estimates home',permission='est.estimate.view',icon='erp.group.commercial',flag='ff.est.p0901'
 WHERE id='/estimates';
UPDATE ui_navigation_entries SET group_name='Estimation',group_order=9,position=19 WHERE id='/est/rates';
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/est/estimates','Estimation',9,'Estimates','est.estimate.view','folder','ff.est.p0901',0,15,'2026-12-22','2026-12-22','migration','migration'),
('/est/estimate','Estimation',9,'Estimate','est.estimate.view','folder','ff.est.p0901',0,16,'2026-12-22','2026-12-22','migration','migration'),
('/est/estimate/new','Estimation',9,'New estimate','est.estimate.create','folder','ff.est.p0901',0,17,'2026-12-22','2026-12-22','migration','migration'),
('/admin/rate-analyses','Estimation',9,'Rate analysis','mdm.analyse.view','folder','ff.est.p0901',0,18,'2026-12-22','2026-12-22','migration','migration')
ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS est_cost_allocations (
 id TEXT PRIMARY KEY,
 company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL,
 estimate_id TEXT NOT NULL REFERENCES est_documents(id),
 category TEXT NOT NULL, amount_paise INTEGER NOT NULL CHECK(amount_paise>=0),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,estimate_id,category)
);
CREATE INDEX IF NOT EXISTS est_cost_allocations_company_id_idx ON est_cost_allocations(company_id,project_id);
CREATE INDEX IF NOT EXISTS est_cost_allocations_project_id_idx ON est_cost_allocations(project_id);
CREATE INDEX IF NOT EXISTS est_cost_allocations_estimate_id_idx ON est_cost_allocations(estimate_id);
