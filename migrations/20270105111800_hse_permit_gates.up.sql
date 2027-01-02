-- ERP-118: the permit to work asked for from the work itself, and the hard gates of the
-- labour, the measurement, the crane log and the pour.
-- The times when a permit was stopped and went on again: [{from,to}]. Work in between was
-- not under this permit.
ALTER TABLE hse_permits ADD COLUMN stops_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(stops_json));
-- The end that the supervisor and the Safety Engineer were warned of.
ALTER TABLE hse_permits ADD COLUMN warned_to TEXT;
-- The refused permit that this one was asked for again from.
ALTER TABLE hse_permits ADD COLUMN again_of TEXT REFERENCES hse_permits(id);
CREATE INDEX IF NOT EXISTS hse_permits_again_of_idx ON hse_permits(again_of);
CREATE INDEX IF NOT EXISTS hse_permits_place_idx ON hse_permits(company_id,project_id,location_key,valid_to);
-- The log of the gates names the crane and the pour card too. The older table allowed no
-- other gate, so its rows move to a new one.
CREATE TABLE hse_gate_log_new (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 at TEXT NOT NULL,
 day TEXT NOT NULL,
 gate TEXT NOT NULL DEFAULT 'REQUEST' CHECK(gate IN ('REQUEST','DECISION','WORK','PERMIT_WORKER','GATE','MACHINE','LABOUR','MEASURE','POUR')),
 permit_id TEXT REFERENCES hse_permits(id),
 permit_type TEXT,
 work_item_id TEXT REFERENCES site_work_items(id),
 worker_id TEXT REFERENCES hse_workers(id),
 machine_id TEXT REFERENCES plant_machines(id),
 pour_card_id TEXT REFERENCES qa_pour_cards(id),
 location TEXT,
 reason TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
INSERT INTO hse_gate_log_new(id,company_id,project_id,created_at,created_by,updated_at,updated_by,deleted_at,version,at,day,gate,permit_id,permit_type,work_item_id,worker_id,location,reason)
 SELECT id,company_id,project_id,created_at,created_by,updated_at,updated_by,deleted_at,version,at,day,gate,permit_id,permit_type,work_item_id,worker_id,location,reason FROM hse_gate_log;
DROP TABLE hse_gate_log;
ALTER TABLE hse_gate_log_new RENAME TO hse_gate_log;
CREATE INDEX IF NOT EXISTS hse_gate_log_scope_idx ON hse_gate_log(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_gate_log_project_id_idx ON hse_gate_log(project_id);
CREATE INDEX IF NOT EXISTS hse_gate_log_permit_id_idx ON hse_gate_log(permit_id);
CREATE INDEX IF NOT EXISTS hse_gate_log_work_item_id_idx ON hse_gate_log(work_item_id);
CREATE INDEX IF NOT EXISTS hse_gate_log_worker_id_idx ON hse_gate_log(worker_id);
CREATE INDEX IF NOT EXISTS hse_gate_log_machine_id_idx ON hse_gate_log(machine_id);
CREATE INDEX IF NOT EXISTS hse_gate_log_pour_card_id_idx ON hse_gate_log(pour_card_id);
CREATE INDEX IF NOT EXISTS hse_gate_log_day_idx ON hse_gate_log(project_id,day);
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/hse/permit-request','Safety',8,'Request a permit','hse.permit.create','site','ff.hse.p2104',1,13.2,'2027-01-05','2027-01-05','migration','migration'),
('/hse/permit-board','Safety',8,'Permit board','hse.permit.view','site','ff.hse.p2104',1,13.4,'2027-01-05','2027-01-05','migration','migration'),
('/hse/permit-approvals','Safety',8,'Permits waiting for me','hse.permit.view','site','ff.hse.p2104',1,13.6,'2027-01-05','2027-01-05','migration','migration') ON CONFLICT DO NOTHING;
