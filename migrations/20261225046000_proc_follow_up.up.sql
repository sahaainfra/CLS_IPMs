-- What a goods receipt or a vendor bill adds to an order line, once for each event.
CREATE TABLE proc_order_movements (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 order_line_id TEXT NOT NULL REFERENCES proc_order_lines(id), schedule_id TEXT REFERENCES proc_order_schedules(id),
 kind TEXT NOT NULL CHECK(kind IN ('RECEIPT','BILL')), event_key TEXT NOT NULL, doc_no TEXT NOT NULL,
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0), amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 moved_on TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX proc_order_movements_company_id_event_key_key ON proc_order_movements(company_id,event_key);
CREATE INDEX proc_order_movements_company_id_project_id_idx ON proc_order_movements(company_id,project_id);
CREATE INDEX proc_order_movements_project_id_idx ON proc_order_movements(project_id);
CREATE INDEX proc_order_movements_order_line_id_idx ON proc_order_movements(order_line_id);
CREATE INDEX proc_order_movements_schedule_id_idx ON proc_order_movements(schedule_id);
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/proc/follow-up','Procurement',13,'Delivery follow-up','proc.order.view','folder','ff.proc.p1505',1,27,'2026-12-25','2026-12-25','migration','migration'),
('/proc/last-rates','Procurement',13,'Last purchase rates','proc.rates.view','folder','ff.proc.p1505',1,28,'2026-12-25','2026-12-25','migration','migration')
ON CONFLICT DO NOTHING;
