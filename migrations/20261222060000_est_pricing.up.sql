CREATE TABLE IF NOT EXISTS est_settings (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 code TEXT NOT NULL, payload TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(company_id,code)
);
ALTER TABLE est_items ADD COLUMN work_item_id TEXT REFERENCES mdm_items(id);
CREATE INDEX IF NOT EXISTS est_items_work ON est_items(work_item_id);
ALTER TABLE est_items ADD COLUMN wbs_code TEXT;
ALTER TABLE est_items ADD COLUMN pricing TEXT;
ALTER TABLE est_items ADD COLUMN position INTEGER;
ALTER TABLE est_resources ADD COLUMN resource_type TEXT;
ALTER TABLE est_resources ADD COLUMN source_snapshot TEXT;
ALTER TABLE est_documents ADD COLUMN gst_treatment TEXT NOT NULL DEFAULT 'CREDIT' CHECK(gst_treatment IN ('CREDIT','LOAD'));
ALTER TABLE est_reviews ADD COLUMN evidence TEXT NOT NULL DEFAULT '{}';
ALTER TABLE est_rate_sources ADD COLUMN level TEXT NOT NULL DEFAULT 'PROJECT';
ALTER TABLE est_rate_sources ADD COLUMN state_code TEXT;
ALTER TABLE est_rate_sources ADD COLUMN city_code TEXT;
UPDATE est_rate_sources SET source_kind='MACHINERY' WHERE source_kind='MACHINE' OR (source_kind='OTHER' AND machine_id IS NOT NULL);
UPDATE est_rate_sources SET source_kind='PLANT' WHERE source_kind='OTHER' AND plant_id IS NOT NULL;
UPDATE ui_navigation_entries SET position=2,label='Rates for analysis',permission='mdm.analyse.view',flag='ff.est.p0901' WHERE id='/est/rates';
INSERT INTO wf_definitions(id,created_at,updated_at,created_by,updated_by,chain,revision,active,steps)
VALUES
('RA_PM:1','2026-12-22','2026-12-22','migration','migration','RA_PM',1,1,'[{"code":"PM","role":"PM","label":"Project Manager"}]'),
('RA_DIR:1','2026-12-22','2026-12-22','migration','migration','RA_DIR',1,1,'[{"code":"DIR","role":"DIR","label":"Director"}]'),
('RA_COMMGR:1','2026-12-22','2026-12-22','migration','migration','RA_COMMGR',1,1,'[{"code":"COMMGR","role":"COMMGR","label":"Commercial Manager"}]') ON CONFLICT DO NOTHING;
