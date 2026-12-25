-- Stock counts, adjustments and scrap. The heads and lines came with inv_core;
-- these are the columns of the blind count, of the reasons and of a write-off.
ALTER TABLE inv_counts ADD COLUMN blind INTEGER NOT NULL DEFAULT 1;
ALTER TABLE inv_counts ADD COLUMN submitted_at TEXT;
ALTER TABLE inv_counts ADD COLUMN posted_on TEXT;
ALTER TABLE inv_count_lines ADD COLUMN book_seq INTEGER NOT NULL DEFAULT 0 CHECK(book_seq>=0);
ALTER TABLE inv_count_lines ADD COLUMN note TEXT;
ALTER TABLE inv_adjustments ADD COLUMN source TEXT CHECK(source IN ('DAMAGED','EXPIRED','UNUSED'));
ALTER TABLE inv_adjustment_lines ADD COLUMN reason TEXT;
ALTER TABLE inv_adjustment_lines ADD COLUMN note TEXT;
ALTER TABLE inv_adjustment_lines ADD COLUMN book_milli INTEGER;
ALTER TABLE inv_adjustment_lines ADD COLUMN counted_milli INTEGER;
-- The allowance of the item on the day of the count, in hundredths of a percent.
ALTER TABLE inv_adjustment_lines ADD COLUMN allowance INTEGER;
ALTER TABLE inv_adjustment_lines ADD COLUMN within INTEGER;
-- Scrap that the work made: the item it was cut from, the scrap item it went
-- into and the issue it came from.
CREATE TABLE IF NOT EXISTS inv_scraps (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 store_id TEXT NOT NULL REFERENCES inv_stores(id),
 item_id TEXT NOT NULL REFERENCES mdm_items(id),
 scrap_item_id TEXT NOT NULL REFERENCES mdm_items(id),
 bin_id TEXT REFERENCES inv_bins(id),
 issue_line_id TEXT NOT NULL REFERENCES inv_issues(id),
 wbs_code TEXT,
 unit TEXT NOT NULL,
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 recorded_on TEXT NOT NULL,
 note TEXT,
 -- The Project Manager has read that the scrap of this work is over the limit.
 seen_by TEXT REFERENCES iam_users(id),
 seen_on TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS inv_scraps_company_id_project_id_idx ON inv_scraps(company_id,project_id);
CREATE INDEX IF NOT EXISTS inv_scraps_project_id_idx ON inv_scraps(project_id);
CREATE INDEX IF NOT EXISTS inv_scraps_store_id_idx ON inv_scraps(store_id);
CREATE INDEX IF NOT EXISTS inv_scraps_item_id_idx ON inv_scraps(item_id);
CREATE INDEX IF NOT EXISTS inv_scraps_scrap_item_id_idx ON inv_scraps(scrap_item_id);
CREATE INDEX IF NOT EXISTS inv_scraps_bin_id_idx ON inv_scraps(bin_id);
CREATE INDEX IF NOT EXISTS inv_scraps_issue_line_id_idx ON inv_scraps(issue_line_id);
CREATE INDEX IF NOT EXISTS inv_scraps_seen_by_idx ON inv_scraps(seen_by);
INSERT INTO core_photo_purposes(id,code,label,created_at,created_by,updated_at,updated_by) VALUES
('COUNT','COUNT','Stack measurement, dip or bin','2026-12-25','migration','2026-12-25','migration'),
('SCRAP','SCRAP','Scrap','2026-12-25','migration','2026-12-25','migration')
ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.inv.p1607:default:*','ff.inv.p1607','default','*',0,'20261225056000_inv_counts','2026-12-25','migration','2026-12-25','migration'),
('ff.inv.p1607:environment:development','ff.inv.p1607','environment','development',1,'20261225056000_inv_counts','2026-12-25','migration','2026-12-25','migration'),
('ff.inv.p1607:environment:test','ff.inv.p1607','environment','test',1,'20261225056000_inv_counts','2026-12-25','migration','2026-12-25','migration')
ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/inv/counts','Stores',14,'Stock counts','inv.home.view','folder','ff.inv.p1607',1,27,'2026-12-25','2026-12-25','migration','migration'),
('/inv/adjustments','Stores',14,'Stock adjustment','inv.home.view','folder','ff.inv.p1607',0,27,'2026-12-25','2026-12-25','migration','migration')
ON CONFLICT DO NOTHING;
