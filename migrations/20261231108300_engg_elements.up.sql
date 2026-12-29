-- The structural elements that a revision of a drawing shows: a footing, a
-- column, a pier. revision_id is the source of the element. When that revision
-- is replaced the row is closed, and the element waits until it is confirmed on
-- the new one.
CREATE TABLE IF NOT EXISTS engg_elements (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 drawing_id TEXT NOT NULL REFERENCES engg_drawings(id),
 revision_id TEXT NOT NULL REFERENCES engg_drawing_revisions(id),
 code TEXT NOT NULL,
 name TEXT NOT NULL,
 wbs_code TEXT,
 location TEXT,
 superseded_at TEXT,
 superseded_by_id TEXT REFERENCES engg_drawing_revisions(id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS engg_elements_scope_idx ON engg_elements(company_id,project_id,code);
CREATE INDEX IF NOT EXISTS engg_elements_project_id_idx ON engg_elements(project_id);
CREATE INDEX IF NOT EXISTS engg_elements_drawing_id_idx ON engg_elements(drawing_id);
CREATE INDEX IF NOT EXISTS engg_elements_revision_id_idx ON engg_elements(revision_id);
CREATE INDEX IF NOT EXISTS engg_elements_superseded_by_id_idx ON engg_elements(superseded_by_id);
CREATE UNIQUE INDEX IF NOT EXISTS engg_elements_key ON engg_elements(revision_id,code) WHERE deleted_at IS NULL;
-- One drawing has its own address. It is not a row of the menu.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/engg/drawing','Drawings',6,'Drawing','engg.drawing.view','files','ff.engg.p1101',0,12,'2026-12-31','2026-12-31','migration','migration') ON CONFLICT DO NOTHING;
