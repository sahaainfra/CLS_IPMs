-- ERP-123: incidents and near misses: the two-minute report, who was told, the stop of the
-- place that only the Safety Manager lifts, the investigation, the papers of the state, the
-- cost with its back-charge, and the man-hours that the safety figures divide by.
-- Two kinds more: damage to property and harm to the environment.
ALTER TABLE hse_incidents ADD COLUMN kind_new TEXT NOT NULL DEFAULT 'NEAR_MISS' CHECK(kind_new IN ('FATALITY','LTI','MEDICAL','FIRST_AID','DANGEROUS','NEAR_MISS','DAMAGE','ENVIRONMENT'));
UPDATE hse_incidents SET kind_new=kind;
ALTER TABLE hse_incidents DROP COLUMN kind;
ALTER TABLE hse_incidents RENAME COLUMN kind_new TO kind;
-- What the person at the site pressed; the Safety Engineer classifies it afterwards.
ALTER TABLE hse_incidents ADD COLUMN reported_as TEXT CHECK(reported_as IN ('INJURY','NEAR_MISS','DAMAGE','FIRE','ENVIRONMENT'));
ALTER TABLE hse_incidents ADD COLUMN voice_file_id TEXT REFERENCES core_files(id);
ALTER TABLE hse_incidents ADD COLUMN geo_distance_m INTEGER CHECK(geo_distance_m>=0);
ALTER TABLE hse_incidents ADD COLUMN work_item_id TEXT REFERENCES site_work_items(id);
-- People without a card of this site, as the reporter wrote them.
ALTER TABLE hse_incidents ADD COLUMN people_note TEXT;
-- The people who were told with the report: [user id].
ALTER TABLE hse_incidents ADD COLUMN told_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(told_json));
-- After a lost-time injury or a fatality nothing goes on at the place until this is filled.
ALTER TABLE hse_incidents ADD COLUMN lifted_at TEXT;
ALTER TABLE hse_incidents ADD COLUMN lifted_by TEXT REFERENCES iam_users(id);
ALTER TABLE hse_incidents ADD COLUMN lift_note TEXT;
UPDATE hse_incidents SET lifted_at=closed_at WHERE state='CLOSED';
-- The investigation: why, and why again; what happened when; who said what.
ALTER TABLE hse_incidents ADD COLUMN whys_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(whys_json));
ALTER TABLE hse_incidents ADD COLUMN timeline_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(timeline_json));
ALTER TABLE hse_incidents ADD COLUMN statements_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(statements_json));
ALTER TABLE hse_incidents ADD COLUMN lost_days INTEGER CHECK(lost_days>=0);
-- The cost in its parts, in paise; cost_paise is their sum. And the claim to the insurer,
-- which is a memo and no money in the books.
ALTER TABLE hse_incidents ADD COLUMN costs_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(costs_json));
ALTER TABLE hse_incidents ADD COLUMN insurer TEXT;
ALTER TABLE hse_incidents ADD COLUMN insurance_paise INTEGER CHECK(insurance_paise>=0);
ALTER TABLE hse_incidents ADD COLUMN backcharge_state TEXT CHECK(backcharge_state IN ('ASKED','APPROVED','REFUSED','RECOVERED'));
ALTER TABLE hse_incidents ADD COLUMN backcharge_paise INTEGER CHECK(backcharge_paise>0);
ALTER TABLE hse_incidents ADD COLUMN backcharge_clause TEXT;
ALTER TABLE hse_incidents ADD COLUMN backcharge_note TEXT;
ALTER TABLE hse_incidents ADD COLUMN backcharge_by TEXT REFERENCES iam_users(id);
ALTER TABLE hse_incidents ADD COLUMN debit_note_id TEXT REFERENCES ctr_debit_notes(id);
CREATE INDEX IF NOT EXISTS hse_incidents_voice_file_id_idx ON hse_incidents(voice_file_id);
CREATE INDEX IF NOT EXISTS hse_incidents_work_item_id_idx ON hse_incidents(work_item_id);
CREATE INDEX IF NOT EXISTS hse_incidents_lifted_by_idx ON hse_incidents(lifted_by);
CREATE INDEX IF NOT EXISTS hse_incidents_backcharge_by_idx ON hse_incidents(backcharge_by);
CREATE INDEX IF NOT EXISTS hse_incidents_debit_note_id_idx ON hse_incidents(debit_note_id);
CREATE INDEX IF NOT EXISTS hse_incidents_place_idx ON hse_incidents(company_id,project_id,location_key);
ALTER TABLE hse_incident_actions ADD COLUMN kind TEXT NOT NULL DEFAULT 'CORRECTIVE' CHECK(kind IN ('CORRECTIVE','PREVENTIVE'));
-- Which form goes to whom and until when, for each state. The Safety Manager enters it; the
-- ERP holds no form and no time of its own.
CREATE TABLE IF NOT EXISTS hse_statutory_rules (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 state_code TEXT NOT NULL,
 form TEXT NOT NULL,
 law TEXT,
 goes_to TEXT,
 kinds_json TEXT NOT NULL CHECK(json_valid(kinds_json)),
 within_days INTEGER NOT NULL CHECK(within_days BETWEEN 0 AND 365)
);
CREATE INDEX IF NOT EXISTS hse_statutory_rules_scope_idx ON hse_statutory_rules(company_id,state_code);
-- Man-hours of days whose labour was not entered in the ERP, from the muster. lti_on: the
-- last lost-time injury before these days.
CREATE TABLE IF NOT EXISTS hse_man_hours (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 from_on TEXT NOT NULL,
 to_on TEXT NOT NULL,
 hours_milli INTEGER NOT NULL CHECK(hours_milli>=0),
 lti_on TEXT,
 source TEXT NOT NULL,
 CHECK(from_on<=to_on),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS hse_man_hours_scope_idx ON hse_man_hours(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_man_hours_project_id_idx ON hse_man_hours(project_id);
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/hse/incident-report','Safety',8,'Report an incident','hse.incident.create','site','ff.hse.p2109',1,17.8,'2027-01-06','2027-01-06','migration','migration') ON CONFLICT DO NOTHING;
