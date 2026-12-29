-- ERP-084. A drawing that a person takes off a record keeps its reason. The
-- measurement lines have their drawing_refs_json since the entry of the sheets.
CREATE TABLE IF NOT EXISTS engg_ref_removals (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 source_module TEXT NOT NULL,
 source_type TEXT NOT NULL,
 source_id TEXT NOT NULL,
 source_part TEXT NOT NULL DEFAULT '',
 drawing_id TEXT NOT NULL REFERENCES engg_drawings(id),
 reason TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS engg_ref_removals_scope_idx ON engg_ref_removals(company_id,project_id);
CREATE INDEX IF NOT EXISTS engg_ref_removals_project_id_idx ON engg_ref_removals(project_id);
CREATE INDEX IF NOT EXISTS engg_ref_removals_drawing_id_idx ON engg_ref_removals(drawing_id);
CREATE UNIQUE INDEX IF NOT EXISTS engg_ref_removals_key ON engg_ref_removals(company_id,source_module,source_type,source_id,source_part,drawing_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS engg_drawing_uses_time_idx ON engg_drawing_uses(company_id,project_id,used_at);
-- The page of one revision: the codes on the papers and the use log open it.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/engg/file','Drawings',6,'Drawing file','engg.drawing.view','files','ff.engg.p1804',0,21,'2026-12-31','2026-12-31','migration','migration') ON CONFLICT DO NOTHING;
