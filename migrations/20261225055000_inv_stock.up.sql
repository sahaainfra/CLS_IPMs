-- Stock, the item card and reorder. The levels came with inv_core. A
-- suggestion remembers the draft indent that was made for an item of a store.
CREATE TABLE IF NOT EXISTS inv_reorder_suggestions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 store_id TEXT NOT NULL REFERENCES inv_stores(id),
 item_id TEXT NOT NULL REFERENCES mdm_items(id),
 indent_id TEXT NOT NULL REFERENCES proc_indents(id),
 source TEXT NOT NULL CHECK(source IN ('PERSON','NIGHT')),
 suggested_on TEXT NOT NULL,
 run_out_on TEXT,
 dismissed_on TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS inv_reorder_suggestions_company_id_project_id_idx ON inv_reorder_suggestions(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_reorder_suggestions_project_id_idx ON inv_reorder_suggestions(project_id);
CREATE INDEX IF NOT EXISTS inv_reorder_suggestions_store_id_idx ON inv_reorder_suggestions(store_id);
CREATE INDEX IF NOT EXISTS inv_reorder_suggestions_item_id_idx ON inv_reorder_suggestions(item_id);
CREATE UNIQUE INDEX IF NOT EXISTS inv_reorder_suggestions_company_id_indent_id_key ON inv_reorder_suggestions(company_id,indent_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS inv_reorder_suggestions_indent_id_idx ON inv_reorder_suggestions(indent_id);
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.inv.p1606:default:*','ff.inv.p1606','default','*',0,'20261225055000_inv_stock','2026-12-25','migration','2026-12-25','migration'),
('ff.inv.p1606:environment:development','ff.inv.p1606','environment','development',1,'20261225055000_inv_stock','2026-12-25','migration','2026-12-25','migration'),
('ff.inv.p1606:environment:test','ff.inv.p1606','environment','test',1,'20261225055000_inv_stock','2026-12-25','migration','2026-12-25','migration')
ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/inv/stock','Stores',14,'Stock','inv.ledger.view','folder','ff.inv.p1606',1,20,'2026-12-25','2026-12-25','migration','migration'),
('/inv/items','Stores',14,'Item card','inv.ledger.view','folder','ff.inv.p1606',0,20,'2026-12-25','2026-12-25','migration','migration'),
('/inv/reorder','Stores',14,'Reorder','inv.ledger.view','folder','ff.inv.p1606',1,22,'2026-12-25','2026-12-25','migration','migration')
ON CONFLICT DO NOTHING;
