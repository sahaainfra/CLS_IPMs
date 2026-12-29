-- Transmittals, controlled copies and technical queries (ERP-085).
-- A letter for construction names the people who get a copy while it is still a
-- draft, and may go out by itself when its drawings are released.
ALTER TABLE engg_transmittals ADD COLUMN copies_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE engg_transmittals ADD COLUMN on_release INTEGER NOT NULL DEFAULT 0 CHECK(on_release IN (0,1));
ALTER TABLE engg_transmittals ADD COLUMN withdrawn_reason TEXT;
ALTER TABLE engg_rfis ADD COLUMN withdrawn_reason TEXT;
CREATE INDEX IF NOT EXISTS engg_transmittals_state_idx ON engg_transmittals(company_id,project_id,state,due_on);
CREATE INDEX IF NOT EXISTS engg_copies_open_idx ON engg_copies(company_id,project_id,state,sent_at);
CREATE INDEX IF NOT EXISTS engg_rfis_state_idx ON engg_rfis(company_id,project_id,state,due_on);
-- The record thread: what people write on a record itself. One table for every
-- module. entity_type is the table of the record.
CREATE TABLE IF NOT EXISTS ui_record_comments (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 entity_type TEXT NOT NULL,
 entity_id TEXT NOT NULL,
 body TEXT NOT NULL,
 mentions_json TEXT NOT NULL DEFAULT '[]',
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS ui_record_comments_record_idx ON ui_record_comments(company_id,entity_type,entity_id,created_at);
CREATE INDEX IF NOT EXISTS ui_record_comments_project_id_idx ON ui_record_comments(project_id);
-- The pages that a list, a link or My day opens. They are not in the menu.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/engg/transmittal','Drawings',6,'Transmittal','engg.transmittal.view','files','ff.engg.p1103',0,22,'2027-01-01','2027-01-01','migration','migration'),
('/engg/copy','Drawings',6,'Controlled copy','engg.transmittal.view','files','ff.engg.p1805',0,23,'2027-01-01','2027-01-01','migration','migration'),
('/engg/rfi','Drawings',6,'Technical query (TQ)','engg.rfi.view','files','ff.engg.p1104',0,24,'2027-01-01','2027-01-01','migration','migration'),
('/engg/rfi-raise','Drawings',6,'Raise a technical query','engg.rfi.create','files','ff.engg.p1104',0,25,'2027-01-01','2027-01-01','migration','migration') ON CONFLICT DO NOTHING;
