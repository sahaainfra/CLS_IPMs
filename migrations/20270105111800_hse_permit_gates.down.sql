DELETE FROM ui_navigation_entries WHERE id IN ('/hse/permit-request','/hse/permit-board','/hse/permit-approvals') AND created_by='migration';
CREATE TABLE hse_gate_log_new (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 at TEXT NOT NULL,
 day TEXT NOT NULL,
 gate TEXT NOT NULL DEFAULT 'REQUEST' CHECK(gate IN ('REQUEST','DECISION','WORK','PERMIT_WORKER','GATE','MACHINE')),
 permit_id TEXT REFERENCES hse_permits(id),
 permit_type TEXT,
 work_item_id TEXT REFERENCES site_work_items(id),
 worker_id TEXT REFERENCES hse_workers(id),
 location TEXT,
 reason TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
INSERT INTO hse_gate_log_new(id,company_id,project_id,created_at,created_by,updated_at,updated_by,deleted_at,version,at,day,gate,permit_id,permit_type,work_item_id,worker_id,location,reason)
 SELECT id,company_id,project_id,created_at,created_by,updated_at,updated_by,deleted_at,version,at,day,gate,permit_id,permit_type,work_item_id,worker_id,location,reason FROM hse_gate_log WHERE gate NOT IN ('LABOUR','MEASURE','POUR');
DROP TABLE hse_gate_log;
ALTER TABLE hse_gate_log_new RENAME TO hse_gate_log;
CREATE INDEX IF NOT EXISTS hse_gate_log_scope_idx ON hse_gate_log(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_gate_log_project_id_idx ON hse_gate_log(project_id);
CREATE INDEX IF NOT EXISTS hse_gate_log_permit_id_idx ON hse_gate_log(permit_id);
CREATE INDEX IF NOT EXISTS hse_gate_log_work_item_id_idx ON hse_gate_log(work_item_id);
CREATE INDEX IF NOT EXISTS hse_gate_log_worker_id_idx ON hse_gate_log(worker_id);
CREATE INDEX IF NOT EXISTS hse_gate_log_day_idx ON hse_gate_log(project_id,day);
DROP INDEX IF EXISTS hse_permits_place_idx;
DROP INDEX IF EXISTS hse_permits_again_of_idx;
ALTER TABLE hse_permits DROP COLUMN again_of;
ALTER TABLE hse_permits DROP COLUMN warned_to;
ALTER TABLE hse_permits DROP COLUMN stops_json;
