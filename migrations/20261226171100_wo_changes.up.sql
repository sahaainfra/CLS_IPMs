CREATE TABLE IF NOT EXISTS ctr_wo_revisions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 work_order_id TEXT NOT NULL REFERENCES ctr_work_orders(id), rev_no INTEGER NOT NULL CHECK(rev_no>0),
 kind TEXT NOT NULL CHECK(kind IN ('AMEND','SHORT_CLOSE','CANCEL')),
 state TEXT NOT NULL DEFAULT 'DRAFT', reason TEXT NOT NULL, reason_type TEXT NOT NULL, route TEXT NOT NULL,
 data TEXT NOT NULL CHECK(json_valid(data)), change_paise INTEGER NOT NULL, decided_on TEXT,
 UNIQUE(work_order_id,rev_no), FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS ctr_one_pending_revision ON ctr_wo_revisions(work_order_id)
 WHERE state IN ('DRAFT','SUBMITTED','RETURNED') AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS ctr_pv_indices (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 name TEXT NOT NULL, month TEXT NOT NULL, value_milli INTEGER NOT NULL CHECK(value_milli>0), source TEXT NOT NULL, checked_by TEXT, checked_at TEXT,
 UNIQUE(company_id,project_id,name,month), FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS ctr_pv_periods (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 work_order_id TEXT NOT NULL REFERENCES ctr_work_orders(id), bill_id TEXT NOT NULL UNIQUE REFERENCES ctr_bills(id),
 month TEXT NOT NULL, working TEXT NOT NULL CHECK(json_valid(working)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);

-- Backstop for any writer of a measurement. The application supplies the item-specific message.
CREATE VIEW IF NOT EXISTS ctr_measurement_limits AS
 SELECT i.id item_id,i.company_id,i.project_id,i.work_order_id,i.certified_milli,
 i.quantity_milli + (i.quantity_milli * coalesce(o.tolerance_bp,0))/10000 allowed,
 json_extract(i.work_detail,'$.extraApprovedOn') approved_on,
 coalesce((SELECT json_extract(v.value,'$') FROM ctr_options v WHERE v.company_id=i.company_id
 AND (v.project_id=i.project_id OR v.project_id IS NULL) AND v.deleted_at IS NULL
 AND v.key='ctr.opt.extra_item_prior_approval' ORDER BY v.project_id IS NULL LIMIT 1),1) prior_required
 FROM ctr_work_order_items i JOIN ctr_work_orders o ON o.id=i.work_order_id WHERE i.deleted_at IS NULL;

CREATE TRIGGER IF NOT EXISTS ctr_measured_insert BEFORE INSERT ON ctr_measurement_lines
WHEN NEW.deleted_at IS NULL BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM ctr_measurement_limits i JOIN ctr_measurements m ON m.work_order_id=i.work_order_id
 WHERE m.id=NEW.measurement_id AND m.deleted_at IS NULL AND i.item_id=NEW.work_order_item_id AND i.company_id=NEW.company_id AND i.project_id=NEW.project_id
 AND (i.prior_required=0 OR i.approved_on IS NULL OR m.measured_from>=i.approved_on))
 THEN RAISE(ABORT,'Extra item not approved before the work: start an amendment') END;
 SELECT CASE WHEN NEW.quantity_milli+i.certified_milli+coalesce((SELECT sum(l.quantity_milli) FROM ctr_measurement_lines l
 JOIN ctr_measurements m ON l.measurement_id=m.id WHERE l.work_order_item_id=i.item_id AND m.deleted_at IS NULL AND l.deleted_at IS NULL
 AND m.state NOT IN ('CANCELLED','WITHDRAWN','REJECTED')),0)>i.allowed THEN RAISE(ABORT,'Needs an amendment') END
 FROM ctr_measurement_limits i WHERE i.item_id=NEW.work_order_item_id;
END;
CREATE TRIGGER IF NOT EXISTS ctr_measured_update BEFORE UPDATE OF measurement_id,work_order_item_id,quantity_milli,deleted_at ON ctr_measurement_lines
WHEN NEW.deleted_at IS NULL BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM ctr_measurement_limits i JOIN ctr_measurements m ON m.work_order_id=i.work_order_id
 WHERE m.id=NEW.measurement_id AND m.deleted_at IS NULL AND i.item_id=NEW.work_order_item_id AND i.company_id=NEW.company_id AND i.project_id=NEW.project_id
 AND (i.prior_required=0 OR i.approved_on IS NULL OR m.measured_from>=i.approved_on))
 THEN RAISE(ABORT,'Extra item not approved before the work: start an amendment') END;
 SELECT CASE WHEN NEW.quantity_milli+i.certified_milli+coalesce((SELECT sum(l.quantity_milli) FROM ctr_measurement_lines l
 JOIN ctr_measurements m ON l.measurement_id=m.id WHERE l.id<>OLD.id AND l.work_order_item_id=i.item_id AND m.deleted_at IS NULL AND l.deleted_at IS NULL
 AND m.state NOT IN ('CANCELLED','WITHDRAWN','REJECTED')),0)>i.allowed THEN RAISE(ABORT,'Needs an amendment') END
 FROM ctr_measurement_limits i WHERE i.item_id=NEW.work_order_item_id;
END;
