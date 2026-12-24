-- The mapping rules of a project: WBS section and resource type to cost code. The lowest position is read first.
CREATE TABLE IF NOT EXISTS fin_wbs_costcode_rules (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 section TEXT NOT NULL, applies_to TEXT NOT NULL,
 cost_code_id TEXT NOT NULL REFERENCES fin_cost_codes(id), position INTEGER NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS fin_wbs_costcode_rules_project ON fin_wbs_costcode_rules(company_id,project_id);
CREATE INDEX IF NOT EXISTS fin_wbs_costcode_rules_only_project ON fin_wbs_costcode_rules(project_id);
CREATE INDEX IF NOT EXISTS fin_wbs_costcode_rules_code ON fin_wbs_costcode_rules(cost_code_id);
CREATE UNIQUE INDEX IF NOT EXISTS fin_wbs_costcode_rules_one ON fin_wbs_costcode_rules(company_id,project_id,section,applies_to) WHERE deleted_at IS NULL;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/finance/wbs-cost-codes','Finance',11,'WBS to Cost Codes','bud.budget.view','folder','ff.mdm.p0605',1,23,'2026-12-24','2026-12-24','migration','migration')
ON CONFLICT DO NOTHING;
