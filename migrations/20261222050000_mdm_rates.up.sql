INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by)
 SELECT 'ff.mdm.p0606:' || scope || ':' || target,'ff.mdm.p0606',scope,target,enabled,'20261222050000_mdm_rates','2026-12-22','migration','2026-12-22','migration'
 FROM (SELECT 'default' AS scope,'*' AS target,0 AS enabled UNION ALL SELECT 'environment','development',1 UNION ALL SELECT 'environment','test',1) AS defaults
 WHERE true ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET label='Rate analyses',flag='ff.mdm.p0606',menu=1 WHERE id='/admin/rate-analyses';
UPDATE ui_navigation_entries SET label='Rate library',group_name='Estimation',group_order=9,position=17 WHERE id='/admin/rate-library';
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/admin/schedule-of-rates','Estimation',9,'Schedule of rates','mdm.analyse.view','folder','ff.mdm.p0606',0,32,'2026-12-22','2026-12-22','migration','migration'),
('/admin/rate-analyses/analysis','Estimation',9,'Rate analysis','mdm.analyse.view','folder','ff.mdm.p0606',0,33,'2026-12-22','2026-12-22','migration','migration'),
('/admin/rate-analyses/impact','Estimation',9,'Rate change impact','mdm.analyse.view','folder','ff.mdm.p0606',0,34,'2026-12-22','2026-12-22','migration','migration') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS ra_sor_books (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 authority_id TEXT NOT NULL, discipline TEXT NOT NULL, book_kind TEXT NOT NULL, code TEXT NOT NULL,
 state_code TEXT, region_label TEXT NOT NULL, year_label TEXT NOT NULL,
 effective_from TEXT NOT NULL, effective_to TEXT, state TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id,authority_id,code,year_label)
);
CREATE INDEX IF NOT EXISTS ra_sor_books_project ON ra_sor_books(project_id,company_id);
CREATE INDEX IF NOT EXISTS ra_sor_books_authority ON ra_sor_books(authority_id);
CREATE TABLE IF NOT EXISTS ra_sor_items (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 book_id TEXT NOT NULL REFERENCES ra_sor_books(id), chapter_id TEXT, level INTEGER NOT NULL,
 code TEXT NOT NULL, full_description TEXT NOT NULL, unit TEXT NOT NULL, rate_paise INTEGER NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code),
 UNIQUE(company_id,project_id,book_id,code)
);
CREATE INDEX IF NOT EXISTS ra_sor_items_project ON ra_sor_items(project_id,company_id);
CREATE INDEX IF NOT EXISTS ra_sor_items_book ON ra_sor_items(book_id);
CREATE INDEX IF NOT EXISTS ra_sor_items_chapter ON ra_sor_items(chapter_id);
