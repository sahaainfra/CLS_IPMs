CREATE TABLE IF NOT EXISTS wf_line_decisions (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 instance_id TEXT,cycle INTEGER,task_id TEXT,line_id TEXT,decision TEXT,reason TEXT,fields TEXT,UNIQUE(task_id,line_id)
);
CREATE TABLE IF NOT EXISTS wf_conditions (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 instance_id TEXT,cycle INTEGER,owner_id TEXT,due TEXT,body TEXT
);
CREATE TABLE IF NOT EXISTS wf_queries (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 instance_id TEXT,task_id TEXT,cycle INTEGER,recipient TEXT,question TEXT,answer TEXT,answered_at TEXT,files TEXT,answer_files TEXT
);
CREATE TABLE IF NOT EXISTS wf_cycle_snapshots (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 instance_id TEXT,cycle INTEGER,details TEXT,UNIQUE(instance_id,cycle)
);
CREATE TABLE IF NOT EXISTS wf_submit_checklists (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 doc_type TEXT,item TEXT,kind TEXT,field TEXT,from_paise INTEGER,mandatory INTEGER,UNIQUE(company_id,doc_type,item)
);
CREATE TABLE IF NOT EXISTS wf_seen (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 instance_id TEXT,cycle INTEGER,user_id TEXT,UNIQUE(instance_id,cycle,user_id)
);
CREATE TABLE IF NOT EXISTS wf_remark_files (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 instance_id TEXT,cycle INTEGER,task_id TEXT,files TEXT
);
CREATE TABLE IF NOT EXISTS wf_factor_checks (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 task_id TEXT,session_ref TEXT,passed INTEGER,used INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS wf_held_drafts (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 instance_id TEXT,cycle INTEGER,maker TEXT,lines TEXT
);
CREATE TABLE IF NOT EXISTS wf_policy_changes (
 id TEXT PRIMARY KEY,company_id TEXT,created_at TEXT NOT NULL,created_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,deleted_at TEXT,version INTEGER NOT NULL DEFAULT 1,
 code TEXT,setting TEXT,project_id TEXT
);
INSERT OR IGNORE INTO wf_submit_checklists(id,doc_type,item,kind,field,from_paise,mandatory,created_at,created_by,updated_at,updated_by) VALUES('HR_WORK:base','HR_WORK','Request title','field','title',0,1,'2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO wf_submit_checklists(id,doc_type,item,kind,field,from_paise,mandatory,created_at,created_by,updated_at,updated_by) VALUES('HR_PAYROLL:base','HR_PAYROLL','Payroll number','field','number',0,1,'2026-12-20','migration','2026-12-20','migration');
INSERT OR IGNORE INTO wf_submit_checklists(id,doc_type,item,kind,field,from_paise,mandatory,created_at,created_by,updated_at,updated_by) VALUES('HR_EXPENSE:base','HR_EXPENSE','Expense title','field','title',0,1,'2026-12-20','migration','2026-12-20','migration');
ALTER TABLE wf_authority_limits ADD COLUMN step_up_paise INTEGER;
ALTER TABLE wf_authority_limits ADD COLUMN fast_lane_paise INTEGER;
