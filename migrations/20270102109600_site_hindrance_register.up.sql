-- The hindrance register (ERP-096): the work that stopped, the idle people and
-- machines, half days, and the Project Manager in the approval of a cause of the
-- client. days_milli and working_milli count in thousandths of a day, so that half
-- a day has its place; full_day_hours is the setting that a closed one was counted
-- with; days_lost and working_days stay the days that a stop touches.
ALTER TABLE site_hindrances ADD COLUMN work_item_id TEXT REFERENCES site_work_items(id);
ALTER TABLE site_hindrances ADD COLUMN evidence_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE site_hindrances ADD COLUMN idle_note TEXT;
ALTER TABLE site_hindrances ADD COLUMN days_milli INTEGER;
ALTER TABLE site_hindrances ADD COLUMN working_milli INTEGER;
ALTER TABLE site_hindrances ADD COLUMN full_day_hours INTEGER;
CREATE INDEX IF NOT EXISTS site_hindrances_work_item_id_idx ON site_hindrances(work_item_id);
CREATE INDEX IF NOT EXISTS site_hindrances_from_idx ON site_hindrances(company_id,project_id,from_at);
UPDATE site_hindrances SET days_milli=days_lost*1000,working_milli=working_days*1000 WHERE days_lost IS NOT NULL;
CREATE TABLE IF NOT EXISTS site_hindrance_works (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 hindrance_id TEXT NOT NULL REFERENCES site_hindrances(id),
 position INTEGER NOT NULL,
 activity_id TEXT REFERENCES plan_activities(id),
 wbs_code TEXT,
 CHECK(activity_id IS NOT NULL OR wbs_code IS NOT NULL),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS site_hindrance_works_company_id_idx ON site_hindrance_works(company_id);
CREATE INDEX IF NOT EXISTS site_hindrance_works_project_id_idx ON site_hindrance_works(project_id,company_id);
CREATE INDEX IF NOT EXISTS site_hindrance_works_hindrance_id_idx ON site_hindrance_works(hindrance_id);
CREATE INDEX IF NOT EXISTS site_hindrance_works_activity_id_idx ON site_hindrance_works(activity_id);
INSERT INTO site_hindrance_works(id,company_id,project_id,created_at,created_by,updated_at,updated_by,hindrance_id,position,activity_id,wbs_code)
 SELECT 'work:'||id,company_id,project_id,created_at,created_by,updated_at,updated_by,id,0,activity_id,wbs_code FROM site_hindrances WHERE deleted_at IS NULL AND (activity_id IS NOT NULL OR wbs_code IS NOT NULL);
-- People and machines that stood still. The rate is read from the approved rates
-- and written with the amount when the hindrance is closed: null means that no
-- approved rate was there.
CREATE TABLE IF NOT EXISTS site_hindrance_idle (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 hindrance_id TEXT NOT NULL REFERENCES site_hindrances(id),
 position INTEGER NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('LABOUR','PLANT')),
 trade TEXT, skill TEXT, contractor TEXT,
 machine_id TEXT REFERENCES plant_machines(id),
 headcount INTEGER NOT NULL CHECK(headcount>0),
 days_milli INTEGER CHECK(days_milli IS NULL OR days_milli>0),
 rate_source TEXT, rate_id TEXT,
 rate_paise INTEGER CHECK(rate_paise IS NULL OR rate_paise>0),
 amount_paise INTEGER CHECK(amount_paise IS NULL OR amount_paise>=0),
 CHECK((kind='PLANT')=(machine_id IS NOT NULL)),
 CHECK((kind='LABOUR')=(trade IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS site_hindrance_idle_company_id_idx ON site_hindrance_idle(company_id);
CREATE INDEX IF NOT EXISTS site_hindrance_idle_project_id_idx ON site_hindrance_idle(project_id,company_id);
CREATE INDEX IF NOT EXISTS site_hindrance_idle_hindrance_id_idx ON site_hindrance_idle(hindrance_id);
CREATE INDEX IF NOT EXISTS site_hindrance_idle_machine_id_idx ON site_hindrance_idle(machine_id);
-- A cause of the client also needs the Project Manager.
UPDATE wf_definitions SET active=0 WHERE id='SITE_HINDRANCE:1' AND created_by='migration' AND active=1;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('SITE_HINDRANCE:2','SITE_HINDRANCE',2,'[{"code":"CM","role":"CM","label":"Construction Manager"},{"code":"PM","role":"PM","label":"Project Manager","when":{"field":"cause","equals":"CLIENT"},"reason":"The cause is not the client"}]',0,'2027-01-02','migration','2027-01-02','migration') ON CONFLICT DO NOTHING;
UPDATE wf_definitions SET active=1 WHERE id='SITE_HINDRANCE:2' AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_definitions d WHERE d.chain=wf_definitions.chain AND d.active=1);
