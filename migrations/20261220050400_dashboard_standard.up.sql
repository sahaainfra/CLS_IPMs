CREATE TABLE IF NOT EXISTS ui_home_samples (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 module TEXT,scope TEXT,reader TEXT,day TEXT,tiles TEXT,UNIQUE(company_id,module,scope,reader,day)
);
CREATE TABLE IF NOT EXISTS ui_dashboard_downloads (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 module TEXT,scope TEXT,as_of TEXT,filters TEXT,format TEXT
);
