CREATE TABLE IF NOT EXISTS core_posting_queue (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 event_id TEXT NOT NULL UNIQUE REFERENCES wf_outbox(id),module TEXT NOT NULL,event_name TEXT NOT NULL,doc_type TEXT NOT NULL,doc_no TEXT NOT NULL,doc_id TEXT NOT NULL,project_id TEXT NOT NULL,wbs_code TEXT,budget_line TEXT,cost_code TEXT,party TEXT,amount_paise INTEGER NOT NULL,tax_split TEXT NOT NULL,posting_date TEXT NOT NULL,state TEXT NOT NULL DEFAULT 'WAITING' CHECK(state IN ('WAITING','PICKED','FAILED')),picked_at TEXT,journal_id TEXT,failure_reason TEXT
);
CREATE INDEX IF NOT EXISTS core_posting_queue_scope ON core_posting_queue(company_id);
CREATE TABLE IF NOT EXISTS core_idempotency_keys (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 actor TEXT NOT NULL,method TEXT NOT NULL,path TEXT NOT NULL,request_key TEXT NOT NULL,request_hash TEXT NOT NULL,response_json TEXT NOT NULL,status INTEGER NOT NULL, UNIQUE(company_id,actor,method,path,request_key)
);
CREATE INDEX IF NOT EXISTS core_idempotency_keys_scope ON core_idempotency_keys(company_id);
CREATE TABLE IF NOT EXISTS ntf_approval_alerts (
 id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL,created_by TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 instance_id TEXT NOT NULL,doc_type TEXT NOT NULL,doc_id TEXT NOT NULL,number TEXT NOT NULL,project_id TEXT NOT NULL,module TEXT NOT NULL,cycle INTEGER NOT NULL,final_act TEXT NOT NULL,approved_at TEXT NOT NULL,approved_by TEXT NOT NULL,posted_at TEXT,state TEXT NOT NULL DEFAULT 'RECORDED' CHECK(state IN ('RECORDED','POSTED')), UNIQUE(company_id,instance_id,cycle)
);
CREATE INDEX IF NOT EXISTS ntf_approval_alerts_scope ON ntf_approval_alerts(company_id);
