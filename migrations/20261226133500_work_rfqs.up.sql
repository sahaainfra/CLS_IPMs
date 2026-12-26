-- Work keeps the same numbers, vendors, quantities and prices as other procurement.
ALTER TABLE proc_rfqs ADD COLUMN work_scope TEXT CHECK(work_scope IS NULL OR json_valid(work_scope));
ALTER TABLE proc_rfq_lines ADD COLUMN work_source TEXT CHECK(work_source IS NULL OR json_valid(work_source));
ALTER TABLE proc_quotes ADD COLUMN work_offer TEXT CHECK(work_offer IS NULL OR json_valid(work_offer));
ALTER TABLE proc_comparisons ADD COLUMN work_choice TEXT CHECK(work_choice IS NULL OR json_valid(work_choice));
ALTER TABLE bud_lines ADD COLUMN work_rates TEXT CHECK(work_rates IS NULL OR json_valid(work_rates));
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by)
 SELECT '/ctr/work-rfqs',group_name,group_order,'Work RFQs','ctr.workorder.view','folder','ff.ctr.p1705',1,25,'2026-12-26','2026-12-26','migration','migration' FROM ui_navigation_entries WHERE id='/ctr/sub';
