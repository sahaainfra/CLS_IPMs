-- ERP-106. The desk of the Quality team for the day, and the client's consultant who
-- witnesses requests in the partner portal.
-- A Quality Engineer gives the inspections of a period to another one (leave, another
-- site). The delegation itself stands in the one approval engine.
CREATE TABLE IF NOT EXISTS qa_handovers (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 from_user TEXT NOT NULL REFERENCES iam_users(id),
 to_user TEXT NOT NULL REFERENCES iam_users(id) CHECK(to_user<>from_user),
 from_on TEXT NOT NULL,
 to_on TEXT NOT NULL CHECK(to_on>=from_on),
 starts_at TEXT NOT NULL,
 ends_at TEXT NOT NULL CHECK(ends_at>starts_at),
 reason TEXT NOT NULL,
 delegation_id TEXT NOT NULL REFERENCES wf_delegations(id),
 ended_at TEXT,
 ended_by TEXT REFERENCES iam_users(id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS qa_handovers_scope_idx ON qa_handovers(company_id,project_id,to_user);
CREATE INDEX IF NOT EXISTS qa_handovers_project_id_idx ON qa_handovers(project_id);
CREATE INDEX IF NOT EXISTS qa_handovers_from_user_idx ON qa_handovers(from_user);
CREATE INDEX IF NOT EXISTS qa_handovers_to_user_idx ON qa_handovers(to_user);
CREATE INDEX IF NOT EXISTS qa_handovers_ended_by_idx ON qa_handovers(ended_by);
CREATE INDEX IF NOT EXISTS qa_handovers_delegation_id_idx ON qa_handovers(delegation_id);
-- The order in which a person walks the site on a day, when it is not the one by time.
CREATE TABLE IF NOT EXISTS qa_day_orders (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 user_id TEXT NOT NULL REFERENCES iam_users(id),
 day TEXT NOT NULL,
 rows_json TEXT NOT NULL CHECK(json_valid(rows_json)),
 UNIQUE(company_id,project_id,user_id,day),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS qa_day_orders_project_id_idx ON qa_day_orders(project_id);
CREATE INDEX IF NOT EXISTS qa_day_orders_user_id_idx ON qa_day_orders(user_id);
-- A delegation for one project only. Empty: for every project of the role, as before.
ALTER TABLE wf_delegations ADD COLUMN place TEXT;
-- Who signed for the client, as the person wrote it, and how far from the site.
ALTER TABLE qa_inspection_requests ADD COLUMN consultant_designation TEXT;
ALTER TABLE qa_inspection_requests ADD COLUMN consultant_organisation TEXT;
ALTER TABLE qa_inspection_requests ADD COLUMN consultant_distance_m INTEGER CHECK(consultant_distance_m>=0);
