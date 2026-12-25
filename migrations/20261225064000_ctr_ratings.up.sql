CREATE TABLE IF NOT EXISTS ctr_sub_ratings (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 subcontractor_id TEXT NOT NULL REFERENCES ctr_subcontractors(id),
 period TEXT NOT NULL, run_no INTEGER NOT NULL CHECK(run_no>0),
 components TEXT NOT NULL, weights TEXT NOT NULL,
 score_bp INTEGER NOT NULL CHECK(score_bp BETWEEN 0 AND 10000),
 reason TEXT NOT NULL,
 UNIQUE(company_id,project_id,subcontractor_id,period,run_no),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ctr_sub_ratings_project ON ctr_sub_ratings(project_id,company_id);
CREATE INDEX IF NOT EXISTS ctr_sub_ratings_firm ON ctr_sub_ratings(subcontractor_id,period);
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/ctr/sub-dashboard','Subcontracts',14,'Subcontractor dashboard','ctr.subcontractor.view','folder','ff.ctr.p1704',0,235,'2026-12-25','2026-12-25','migration','migration')
ON CONFLICT DO NOTHING;
