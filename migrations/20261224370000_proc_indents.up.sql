-- item_request_id is a request of the item master: a row of mdm_changes or of mdm_work.
ALTER TABLE proc_indent_lines ADD COLUMN item_request_id TEXT;
-- The rate the maker expects for something the budget does not have.
ALTER TABLE proc_indent_lines ADD COLUMN expected_rate_paise INTEGER NOT NULL DEFAULT 0;
-- What the budget line has left after this line, as the budget last answered.
ALTER TABLE proc_indent_lines ADD COLUMN left_after_milli INTEGER;
ALTER TABLE proc_indent_lines ADD COLUMN left_after_paise INTEGER;
-- The rest of a split line names the line it was cut from.
ALTER TABLE proc_indent_lines ADD COLUMN split_from_id TEXT REFERENCES proc_indent_lines(id);
CREATE INDEX IF NOT EXISTS proc_indent_lines_split ON proc_indent_lines(split_from_id);
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/proc/indents','Procurement',13,'Indents','proc.indent.view','folder','ff.proc.p1502',1,22,'2026-12-25','2026-12-25','migration','migration')
ON CONFLICT DO NOTHING;
