UPDATE ui_navigation_entries SET menu=1 WHERE id IN ('/est/estimates','/est/estimate/new');
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
 SELECT 'ff.est.p0902:' || scope || ':' || target,'ff.est.p0902',scope,target,enabled,'20261222040000_est_pages','2026-12-22','migration','2026-12-22','migration'
 FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
 WHERE true ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
 SELECT 'ff.est.p0903:' || scope || ':' || target,'ff.est.p0903',scope,target,enabled,'20261222040000_est_pages','2026-12-22','migration','2026-12-22','migration'
 FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
 WHERE true ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/est/import','Estimation',9,'Import Client BOQ','est.estimate.import','folder','ff.est.p0901',1,20,'2026-12-22','2026-12-22','migration','migration'),
('/est/compare','Estimation',9,'Version comparison','est.estimate.view','folder','ff.est.p0901',1,21,'2026-12-22','2026-12-22','migration','migration'),
('/est/resources','Estimation',9,'Resource summary','est.estimate.view','folder','ff.est.p0901',1,22,'2026-12-22','2026-12-22','migration','migration'),
('/est/takeoffs','Estimation',9,'Take-off sheets','est.takeoff.view','folder','ff.est.p0902',1,23,'2026-12-22','2026-12-22','migration','migration'),
('/est/takeoff','Estimation',9,'Take-off sheet','est.takeoff.view','folder','ff.est.p0902',0,24,'2026-12-22','2026-12-22','migration','migration'),
('/est/bbs','Estimation',9,'Bar bending schedules','est.bb.view','folder','ff.est.p0902',1,25,'2026-12-22','2026-12-22','migration','migration'),
('/est/bbs/sheet','Estimation',9,'BBS editor','est.bb.view','folder','ff.est.p0902',0,26,'2026-12-22','2026-12-22','migration','migration'),
('/est/bbs-summary','Estimation',9,'BBS summary by diameter','est.bb.view','folder','ff.est.p0902',1,27,'2026-12-22','2026-12-22','migration','migration'),
('/est/mto-delta','Estimation',9,'Revision delta report','est.takeoff.view','folder','ff.est.p0902',1,28,'2026-12-22','2026-12-22','migration','migration'),
('/est/mto-explosion','Estimation',9,'Material requirement explosion','est.takeoff.view','folder','ff.est.p0902',1,29,'2026-12-22','2026-12-22','migration','migration'),
('/est/review','Estimation',9,'Estimate review','est.review.view','folder','ff.est.p0903',1,30,'2026-12-22','2026-12-22','migration','migration'),
('/est/bid-price','Estimation',9,'Bid price finalisation','est.review.view','folder','ff.est.p0903',1,31,'2026-12-22','2026-12-22','migration','migration') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS est_versions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL, estimate_id TEXT NOT NULL REFERENCES est_documents(id),revision INTEGER NOT NULL,snapshot TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,estimate_id,revision)
);
CREATE INDEX IF NOT EXISTS est_versions_scope ON est_versions(project_id,company_id);
CREATE INDEX IF NOT EXISTS est_versions_company ON est_versions(company_id,project_id);
CREATE INDEX IF NOT EXISTS est_versions_estimate_id ON est_versions(estimate_id);
CREATE TABLE IF NOT EXISTS est_sheets (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL, kind TEXT NOT NULL,code TEXT NOT NULL,title TEXT NOT NULL,wbs_id TEXT NOT NULL REFERENCES proj_wbs(id),lines TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id,kind,code)
);
CREATE INDEX IF NOT EXISTS est_sheets_scope ON est_sheets(project_id,company_id);
CREATE INDEX IF NOT EXISTS est_sheets_company ON est_sheets(company_id,project_id);
CREATE INDEX IF NOT EXISTS est_sheets_wbs_id ON est_sheets(wbs_id);
CREATE TABLE IF NOT EXISTS est_sheet_history (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL, sheet_id TEXT NOT NULL REFERENCES est_sheets(id),revision INTEGER NOT NULL,lines TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,sheet_id,revision)
);
CREATE INDEX IF NOT EXISTS est_sheet_history_scope ON est_sheet_history(project_id,company_id);
CREATE INDEX IF NOT EXISTS est_sheet_history_company ON est_sheet_history(company_id,project_id);
CREATE INDEX IF NOT EXISTS est_sheet_history_sheet_id ON est_sheet_history(sheet_id);
CREATE TABLE IF NOT EXISTS est_reviews (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL, estimate_id TEXT NOT NULL REFERENCES est_documents(id),estimate_version INTEGER NOT NULL,checks TEXT NOT NULL,assumptions TEXT NOT NULL,sensitivity_milli INTEGER NOT NULL,discount_milli INTEGER NOT NULL,bid_paise INTEGER,state TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,estimate_id)
);
CREATE INDEX IF NOT EXISTS est_reviews_scope ON est_reviews(project_id,company_id);
CREATE INDEX IF NOT EXISTS est_reviews_company ON est_reviews(company_id,project_id);
CREATE INDEX IF NOT EXISTS est_reviews_estimate_id ON est_reviews(estimate_id);
