-- Daily labour (ERP-094). An approved wage rate may say what an hour of overtime
-- costs, and it may be the rate of a labour contractor: the rate card of hired
-- labour, approved like every other wage rate.
ALTER TABLE hr_wages ADD COLUMN contractor TEXT;
ALTER TABLE hr_wages ADD COLUMN ot_hour_paise INTEGER CHECK(ot_hour_paise IS NULL OR ot_hour_paise>0);
ALTER TABLE site_daily_labour_lines ADD COLUMN contractor TEXT;
ALTER TABLE site_daily_labour_lines ADD COLUMN ot_rate_paise INTEGER CHECK(ot_rate_paise IS NULL OR ot_rate_paise>=0);
ALTER TABLE site_daily_labour_lines ADD COLUMN ot_paise INTEGER NOT NULL DEFAULT 0 CHECK(ot_paise>=0);
-- An approved paper never changes. Its correction is a new paper that names it;
-- the approval of the correction reverses the older one.
ALTER TABLE site_daily_labour ADD COLUMN replaces_id TEXT REFERENCES site_daily_labour(id);
ALTER TABLE site_daily_labour ADD COLUMN correct_reason TEXT;
ALTER TABLE site_daily_labour ADD COLUMN reversed_at TEXT;
-- The people that are missing against what is needed, and what the subcontractors
-- promised, as they stood when the paper was saved.
ALTER TABLE site_daily_labour ADD COLUMN short_people INTEGER NOT NULL DEFAULT 0 CHECK(short_people>=0);
ALTER TABLE site_daily_labour ADD COLUMN committed_people INTEGER NOT NULL DEFAULT 0 CHECK(committed_people>=0);
CREATE INDEX IF NOT EXISTS site_daily_labour_replaces_id_idx ON site_daily_labour(replaces_id);
CREATE UNIQUE INDEX IF NOT EXISTS site_daily_labour_replaces_key ON site_daily_labour(replaces_id) WHERE deleted_at IS NULL AND replaces_id IS NOT NULL;
DROP INDEX IF EXISTS site_daily_labour_day_key;
CREATE UNIQUE INDEX IF NOT EXISTS site_daily_labour_day_key ON site_daily_labour(company_id,project_id,coalesce(site_id,''),day) WHERE deleted_at IS NULL AND replaces_id IS NULL;
CREATE INDEX IF NOT EXISTS site_daily_labour_day_idx ON site_daily_labour(company_id,project_id,day);
-- The Site Engineer checks the labour that a Site Supervisor entered. What a Site
-- Engineer entered goes to the Construction Manager.
UPDATE wf_definitions SET active=0 WHERE id='SITE_DAILY_LABOUR:1' AND created_by='migration' AND active=1;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('SITE_DAILY_LABOUR:2','SITE_DAILY_LABOUR',2,'[{"code":"SE","role":"SE","label":"Site Engineer check","when":{"field":"makerRole","equals":""},"reason":"maker is not the Site Supervisor"},{"code":"CM","role":"CM","label":"Construction Manager check","when":{"field":"makerRole","except":""},"reason":"the Site Engineer checks it"}]',0,'2027-01-01','migration','2027-01-01','migration') ON CONFLICT DO NOTHING;
UPDATE wf_definitions SET active=1 WHERE id='SITE_DAILY_LABOUR:2' AND created_by='migration' AND NOT EXISTS (SELECT 1 FROM wf_definitions d WHERE d.chain=wf_definitions.chain AND d.active=1);
