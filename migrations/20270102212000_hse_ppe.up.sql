-- Personal protective equipment (ERP-120): the equipment that Stores holds, the kit of each trade,
-- what each worker has, and what comes back from the subcontractor.
-- Which stock item is which equipment. ppe is the name that a permit type and a kit use;
-- replace_days is entered, and empty where the item has no fixed life.
CREATE TABLE IF NOT EXISTS hse_ppe_items (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 ppe TEXT NOT NULL,
 item_id TEXT NOT NULL REFERENCES mdm_items(id),
 size TEXT NOT NULL DEFAULT '',
 replace_days INTEGER CHECK(replace_days BETWEEN 1 AND 3650),
 state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','STOPPED')),
 UNIQUE(company_id,project_id,item_id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The kit of a trade; the empty trade is for every worker without a kit of the own trade.
-- clause_ppe_json counts only while the clause of the contract that asks for it is named.
CREATE TABLE IF NOT EXISTS hse_ppe_kits (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 trade TEXT NOT NULL DEFAULT '',
 trade_key TEXT NOT NULL DEFAULT '',
 ppe_json TEXT NOT NULL CHECK(json_valid(ppe_json)),
 clause_ppe_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(clause_ppe_json)),
 clause_id TEXT REFERENCES hse_contract_clauses(id),
 UNIQUE(company_id,project_id,trade_key),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- One piece of equipment that one worker got, on one line of an issue slip of Stores. The
-- stock and the cost are the slip's; nothing is counted here a second time.
CREATE TABLE IF NOT EXISTS hse_ppe_issues (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 worker_id TEXT NOT NULL REFERENCES hse_workers(id),
 ppe_item_id TEXT NOT NULL REFERENCES hse_ppe_items(id),
 ppe TEXT NOT NULL,
 slip_id TEXT NOT NULL REFERENCES inv_issue_slips(id),
 issue_line_id TEXT NOT NULL REFERENCES inv_issues(id),
 subcontractor_id TEXT REFERENCES ctr_subcontractors(id),
 work_order_id TEXT REFERENCES ctr_work_orders(id),
 term TEXT CHECK(term IN ('FREE','RECOVER','LOST')),
 day TEXT NOT NULL,
 due_on TEXT,
 value_paise INTEGER NOT NULL CHECK(value_paise>=0),
 early_reason TEXT,
 acknowledged_at TEXT,
 acknowledged_how TEXT CHECK(acknowledged_how IN ('CARD','SIGN')),
 signature_file_id TEXT REFERENCES core_files(id),
 state TEXT NOT NULL DEFAULT 'GIVEN' CHECK(state IN ('GIVEN','RETURNED','DAMAGED','LOST')),
 closed_on TEXT,
 close_reason TEXT,
 photo_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(photo_ids_json)),
 entered_offline INTEGER NOT NULL DEFAULT 0 CHECK(entered_offline IN (0,1)),
 made_at TEXT,
 CHECK((state='GIVEN')=(closed_on IS NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- What the next bill of the work order takes back: a line of a slip that the order recovers
-- (ISSUED), or one piece that was lost or damaged.
CREATE TABLE IF NOT EXISTS hse_ppe_recoveries (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 kind TEXT NOT NULL CHECK(kind IN ('ISSUED','LOST','DAMAGED')),
 work_order_id TEXT NOT NULL REFERENCES ctr_work_orders(id),
 issue_line_id TEXT NOT NULL REFERENCES inv_issues(id),
 ppe_issue_id TEXT REFERENCES hse_ppe_issues(id),
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
 CHECK((kind='ISSUED')=(ppe_issue_id IS NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- A slip that Safety made: PPE to workers. Stores shows it in its own list.
ALTER TABLE inv_issue_slips ADD COLUMN purpose TEXT CHECK(purpose IN ('PPE'));
CREATE INDEX IF NOT EXISTS hse_ppe_items_scope_idx ON hse_ppe_items(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_ppe_items_project_id_idx ON hse_ppe_items(project_id);
CREATE INDEX IF NOT EXISTS hse_ppe_items_item_id_idx ON hse_ppe_items(item_id);
CREATE INDEX IF NOT EXISTS hse_ppe_kits_scope_idx ON hse_ppe_kits(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_ppe_kits_project_id_idx ON hse_ppe_kits(project_id);
CREATE INDEX IF NOT EXISTS hse_ppe_kits_clause_id_idx ON hse_ppe_kits(clause_id);
CREATE INDEX IF NOT EXISTS hse_ppe_issues_scope_idx ON hse_ppe_issues(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_ppe_issues_project_id_idx ON hse_ppe_issues(project_id);
CREATE INDEX IF NOT EXISTS hse_ppe_issues_worker_id_idx ON hse_ppe_issues(worker_id,ppe,state);
CREATE INDEX IF NOT EXISTS hse_ppe_issues_ppe_item_id_idx ON hse_ppe_issues(ppe_item_id);
CREATE INDEX IF NOT EXISTS hse_ppe_issues_slip_id_idx ON hse_ppe_issues(slip_id);
CREATE INDEX IF NOT EXISTS hse_ppe_issues_issue_line_id_idx ON hse_ppe_issues(issue_line_id);
CREATE INDEX IF NOT EXISTS hse_ppe_issues_subcontractor_id_idx ON hse_ppe_issues(subcontractor_id);
CREATE INDEX IF NOT EXISTS hse_ppe_issues_work_order_id_idx ON hse_ppe_issues(work_order_id);
CREATE INDEX IF NOT EXISTS hse_ppe_issues_signature_file_id_idx ON hse_ppe_issues(signature_file_id);
CREATE INDEX IF NOT EXISTS hse_ppe_recoveries_scope_idx ON hse_ppe_recoveries(company_id,project_id);
CREATE INDEX IF NOT EXISTS hse_ppe_recoveries_project_id_idx ON hse_ppe_recoveries(project_id);
CREATE INDEX IF NOT EXISTS hse_ppe_recoveries_work_order_id_idx ON hse_ppe_recoveries(work_order_id);
CREATE INDEX IF NOT EXISTS hse_ppe_recoveries_issue_line_id_idx ON hse_ppe_recoveries(issue_line_id);
-- Each line is recovered once at its issue, each piece once when it is lost or damaged.
CREATE UNIQUE INDEX IF NOT EXISTS hse_ppe_recoveries_line_key ON hse_ppe_recoveries(company_id,issue_line_id) WHERE kind='ISSUED' AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS hse_ppe_recoveries_ppe_issue_id_idx ON hse_ppe_recoveries(ppe_issue_id) WHERE ppe_issue_id IS NOT NULL AND deleted_at IS NULL;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/hse/ppe-issue','Safety',8,'Issue PPE','hse.ppe.issue','site','ff.hse.p2106',1,14.9,'2027-01-02','2027-01-02','migration','migration') ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET label='PPE register' WHERE id='/hse/ppe-register' AND label='PPE';
