-- ERP-107: the register of the NCRs. Who repairs and until when, the cost of the repair
-- line by line with its approved rate, the corrective and preventive actions, the
-- concession, the messages, and the hold of the measured lines at the place of the NCR.
ALTER TABLE qa_ncrs ADD COLUMN photo_ids_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE qa_ncrs ADD COLUMN repair_photo_ids_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE qa_ncrs ADD COLUMN plan TEXT;
ALTER TABLE qa_ncrs ADD COLUMN plan_by TEXT;
ALTER TABLE qa_ncrs ADD COLUMN plan_due_on TEXT;
ALTER TABLE qa_ncrs ADD COLUMN concession_reason TEXT;
ALTER TABLE qa_ncrs ADD COLUMN structural INTEGER NOT NULL DEFAULT 0 CHECK(structural IN (0,1));
ALTER TABLE qa_ncrs ADD COLUMN consultant_state TEXT CHECK(consultant_state IN ('INVITED','SIGNED'));
ALTER TABLE qa_ncrs ADD COLUMN consultant_by TEXT REFERENCES iam_users(id);
ALTER TABLE qa_ncrs ADD COLUMN consultant_at TEXT;
CREATE INDEX qa_ncrs_consultant_by_idx ON qa_ncrs(consultant_by);
CREATE TABLE qa_ncr_costs (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 ncr_id TEXT NOT NULL REFERENCES qa_ncrs(id),
 kind TEXT NOT NULL CHECK(kind IN ('LABOUR','MATERIAL','MACHINE','TEST')),
 position INTEGER NOT NULL,
 trade TEXT, skill TEXT, contractor TEXT,
 item_id TEXT REFERENCES mdm_items(id),
 machine_id TEXT REFERENCES plant_machines(id),
 test_request_id TEXT REFERENCES qa_test_requests(id),
 label TEXT NOT NULL,
 unit TEXT NOT NULL,
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 rate_paise INTEGER CHECK(rate_paise>0),
 rate_source TEXT,
 rate_id TEXT,
 rate_on TEXT,
 amount_paise INTEGER CHECK(amount_paise>=0),
 CHECK((rate_paise IS NULL)=(amount_paise IS NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX qa_ncr_costs_company_id_idx ON qa_ncr_costs(company_id);
CREATE INDEX qa_ncr_costs_project_id_idx ON qa_ncr_costs(project_id);
CREATE INDEX qa_ncr_costs_ncr_id_idx ON qa_ncr_costs(ncr_id);
CREATE INDEX qa_ncr_costs_item_id_idx ON qa_ncr_costs(item_id);
CREATE INDEX qa_ncr_costs_machine_id_idx ON qa_ncr_costs(machine_id);
CREATE INDEX qa_ncr_costs_test_request_id_idx ON qa_ncr_costs(test_request_id);
CREATE TABLE qa_capa_actions (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 ncr_id TEXT NOT NULL REFERENCES qa_ncrs(id),
 kind TEXT NOT NULL CHECK(kind IN ('CORRECTIVE','PREVENTIVE')),
 action TEXT NOT NULL,
 owner_id TEXT NOT NULL REFERENCES iam_users(id),
 due_on TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'OPEN' CHECK(state IN ('OPEN','DONE')),
 evidence TEXT,
 photo_ids_json TEXT NOT NULL DEFAULT '[]',
 done_by TEXT REFERENCES iam_users(id),
 done_at TEXT,
 CHECK((state='DONE')=(done_at IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX qa_capa_actions_company_id_idx ON qa_capa_actions(company_id);
CREATE INDEX qa_capa_actions_project_id_idx ON qa_capa_actions(project_id);
CREATE INDEX qa_capa_actions_ncr_id_idx ON qa_capa_actions(ncr_id);
CREATE INDEX qa_capa_actions_owner_id_idx ON qa_capa_actions(owner_id,state);
CREATE INDEX qa_capa_actions_done_by_idx ON qa_capa_actions(done_by);
CREATE TABLE qa_ncr_comments (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 ncr_id TEXT NOT NULL REFERENCES qa_ncrs(id),
 words TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX qa_ncr_comments_company_id_idx ON qa_ncr_comments(company_id);
CREATE INDEX qa_ncr_comments_project_id_idx ON qa_ncr_comments(project_id);
CREATE INDEX qa_ncr_comments_ncr_id_idx ON qa_ncr_comments(ncr_id);
-- The measured lines that an NCR holds: the same activity at the same place, of the same
-- subcontractor or the same item of the work order. One place may stand inside the other
-- (the line "Pier P8" holds for the NCR "Pier P8, pile P8-3"), and the name of the site in
-- front of a line does not count. An item without a place is held as a whole.
DROP VIEW IF EXISTS ctr_jms_ncrs;
CREATE VIEW ctr_jms_ncrs AS
 SELECT x.line_id,n.* FROM (
  SELECT l.id line_id,l.company_id,l.project_id,l.activity_id,i.id item_id,s.partner_id,
   trim(replace(replace(replace(replace(lower(coalesce((SELECT substr(l.location,length(t.name)+4) FROM proj_sites t WHERE t.company_id=l.company_id AND t.project_id=l.project_id AND t.deleted_at IS NULL AND substr(l.location,1,length(t.name)+3)=t.name||' · ' LIMIT 1),l.location,'')),',',' '),'·',' '),'  ',' '),'  ',' ')) place
  FROM ctr_measurement_lines l
  JOIN ctr_work_order_items i ON i.id=l.work_order_item_id
  JOIN ctr_work_orders o ON o.id=i.work_order_id
  JOIN ctr_subcontractors s ON s.id=o.subcontractor_id
  WHERE l.deleted_at IS NULL) x
 JOIN (
  SELECT q.id ncr_id,q.company_id,q.project_id,q.activity_id,q.ctr_wo_item_id,q.responsible_type,q.responsible_id,
   trim(replace(replace(replace(replace(lower(coalesce((SELECT substr(q.location,length(t.name)+4) FROM proj_sites t WHERE t.company_id=q.company_id AND t.project_id=q.project_id AND t.deleted_at IS NULL AND substr(q.location,1,length(t.name)+3)=t.name||' · ' LIMIT 1),q.location,'')),',',' '),'·',' '),'  ',' '),'  ',' ')) place
  FROM qa_ncrs q WHERE q.deleted_at IS NULL) y ON y.company_id=x.company_id AND y.project_id=x.project_id
  AND ((y.ctr_wo_item_id=x.item_id AND (y.activity_id IS NULL OR x.activity_id IS NULL OR y.activity_id=x.activity_id))
   OR (y.activity_id=x.activity_id AND x.place<>'' AND y.responsible_type='SUBCONTRACTOR' AND y.responsible_id=x.partner_id))
  AND (x.place='' OR instr(y.place||' ',x.place||' ')=1 OR instr(x.place||' ',y.place||' ')=1)
 JOIN qa_ncrs n ON n.id=y.ncr_id;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('QA_NCR_CONCESSION:1','QA_NCR_CONCESSION',1,'[{"code": "PM", "role": "PM", "label": "Project Manager"}]',1,'2027-01-03','migration','2027-01-03','migration') ON CONFLICT DO NOTHING;
