CREATE TABLE IF NOT EXISTS core_print_settings (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 paper TEXT NOT NULL, margins INTEGER NOT NULL, font TEXT NOT NULL, header_colour TEXT NOT NULL, footer_text TEXT NOT NULL,
 show_gstin INTEGER NOT NULL, show_pan INTEGER NOT NULL, show_cin INTEGER NOT NULL,
 logo_file_id TEXT REFERENCES core_files(id), telugu_labels INTEGER NOT NULL, effective_from TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,
 deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1, UNIQUE(company_id,version)
);
CREATE INDEX IF NOT EXISTS print_logo ON core_print_settings(logo_file_id);
CREATE TABLE IF NOT EXISTS core_signoff_versions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 report_key TEXT NOT NULL, boxes_json TEXT NOT NULL, limit_paise INTEGER NOT NULL CHECK(limit_paise>=0), effective_from TEXT NOT NULL,
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,
 deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1, UNIQUE(company_id,report_key,version)
);
INSERT INTO wf_definitions(id,created_at,updated_at,created_by,updated_by,chain,revision,active,steps)
VALUES ('CORE_SIGNOFF:1','2026-12-19T09:00:00Z','2026-12-19T09:00:00Z','migration','migration','CORE_SIGNOFF',1,1,
'[{"code":"SETTINGS_OWNER","role":"ITADM","label":"Company Settings owner"},{"code":"DIR","role":"DIR","label":"Director"}]')
ON CONFLICT(id) DO NOTHING;
