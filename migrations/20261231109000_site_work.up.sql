-- Site work (Step 19): the options, the work desk with its history, the daily
-- labour, the head of the daily measurement, the hindrances and what a person
-- picked on a drawing. The rows of the daily measurement stay in the table that
-- Subcontracts reads (site_daily_measures).
-- The options and the limits of Site work: a value of the company, and one of a
-- project that differs.
CREATE TABLE IF NOT EXISTS site_options (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 key TEXT NOT NULL,
 value TEXT NOT NULL,
 reason TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The work desk. owner_id is whose work it is, holder_id who has it now.
-- crew and crew_needed are people. Quantities are thousandths, rates paise.
CREATE TABLE IF NOT EXISTS site_work_items (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 site_id TEXT REFERENCES proj_sites(id),
 kind TEXT NOT NULL CHECK(kind IN ('TASK','PLAN','REQUEST','FOLLOW_UP')),
 title TEXT NOT NULL,
 detail TEXT,
 day TEXT,
 wbs_code TEXT,
 budget_line_id TEXT REFERENCES bud_lines(id),
 activity_id TEXT REFERENCES plan_activities(id),
 location TEXT,
 boq_line_id TEXT REFERENCES proj_boq_lines(id),
 work_order_id TEXT REFERENCES ctr_work_orders(id),
 work_order_item_id TEXT REFERENCES ctr_work_order_items(id),
 drawing_refs_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(drawing_refs_json)),
 planned_milli INTEGER CHECK(planned_milli>=0),
 unit TEXT,
 actual_milli INTEGER CHECK(actual_milli>=0),
 crew INTEGER CHECK(crew>=0),
 crew_needed INTEGER CHECK(crew_needed>=0),
 labour_rate_paise INTEGER CHECK(labour_rate_paise>=0),
 material_rate_paise INTEGER CHECK(material_rate_paise>=0),
 owner_id TEXT NOT NULL REFERENCES iam_users(id),
 holder_id TEXT NOT NULL REFERENCES iam_users(id),
 reviewer_id TEXT REFERENCES iam_users(id),
 supervisor_id TEXT REFERENCES iam_users(id),
 foreman_name TEXT,
 priority TEXT NOT NULL DEFAULT 'NORMAL' CHECK(priority IN ('NORMAL','HIGH','URGENT')),
 due_on TEXT NOT NULL,
 due_time TEXT,
 evidence TEXT NOT NULL DEFAULT 'NONE' CHECK(evidence IN ('NONE','PHOTO','REFERENCE')),
 state TEXT NOT NULL CHECK(state IN ('ASSIGNED','ACCEPTED','WORKING','BLOCKED','REVIEW','RETURNED','CLOSED','REJECTED','ON_HOLD')),
 blocked_by_json TEXT CHECK(blocked_by_json IS NULL OR json_valid(blocked_by_json)),
 delegated_from TEXT REFERENCES iam_users(id),
 delegate_until TEXT,
 source TEXT NOT NULL DEFAULT 'MANUAL' CHECK(source IN ('MANUAL','WEEKLY_PLAN','WORK_AUTHORISATION','DAILY')),
 source_id TEXT,
 entered_offline INTEGER NOT NULL DEFAULT 0 CHECK(entered_offline IN (0,1)),
 made_at TEXT,
 closed_at TEXT,
 UNIQUE(company_id,reference),
 CHECK(planned_milli IS NULL OR unit IS NOT NULL),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The history of a work item. A row is never changed.
CREATE TABLE IF NOT EXISTS site_work_item_events (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 item_id TEXT NOT NULL REFERENCES site_work_items(id),
 sequence INTEGER NOT NULL,
 action TEXT NOT NULL,
 from_state TEXT,
 to_state TEXT NOT NULL,
 actor_id TEXT NOT NULL REFERENCES iam_users(id),
 holder_id TEXT NOT NULL REFERENCES iam_users(id),
 note TEXT,
 proof TEXT,
 photo_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(photo_ids_json)),
 actual_milli INTEGER CHECK(actual_milli>=0),
 at TEXT NOT NULL,
 made_at TEXT,
 entered_offline INTEGER NOT NULL DEFAULT 0 CHECK(entered_offline IN (0,1)),
 UNIQUE(item_id,sequence),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The labour of one site on one day, one paper. amount_paise is only our own
-- cost: our gangs and hired labour.
CREATE TABLE IF NOT EXISTS site_daily_labour (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 site_id TEXT REFERENCES proj_sites(id),
 day TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','APPROVED')),
 amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 sent_at TEXT,
 approved_at TEXT,
 sent_back TEXT,
 entered_offline INTEGER NOT NULL DEFAULT 0 CHECK(entered_offline IN (0,1)),
 made_at TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- rate_paise is per man-day. A subcontractor's gang has no amount here: it is
-- paid through its measured bill.
CREATE TABLE IF NOT EXISTS site_daily_labour_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 labour_id TEXT NOT NULL REFERENCES site_daily_labour(id),
 position INTEGER NOT NULL,
 category TEXT NOT NULL CHECK(category IN ('STAFF','OWN_GANG','HIRED','SUBCONTRACTOR')),
 subcontractor_id TEXT REFERENCES ctr_subcontractors(id),
 work_order_id TEXT REFERENCES ctr_work_orders(id),
 trade TEXT NOT NULL,
 skill TEXT,
 foreman_name TEXT,
 headcount INTEGER NOT NULL CHECK(headcount>=0),
 man_days_milli INTEGER NOT NULL CHECK(man_days_milli>=0),
 ot_hours_milli INTEGER NOT NULL DEFAULT 0 CHECK(ot_hours_milli>=0),
 needed INTEGER CHECK(needed>=0),
 rate_source TEXT CHECK(rate_source IN ('WAGE_RATE','AGREED')),
 rate_id TEXT REFERENCES hr_wages(id),
 rate_note TEXT,
 rate_paise INTEGER CHECK(rate_paise>=0),
 amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 split_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(split_json)),
 CHECK(category IN ('OWN_GANG','HIRED') OR amount_paise=0),
 CHECK((category='SUBCONTRACTOR')=(subcontractor_id IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- The head of the measurement of one site on one day. Its rows are in
-- site_daily_measures.
CREATE TABLE IF NOT EXISTS site_daily_measure_sheets (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 site_id TEXT REFERENCES proj_sites(id),
 day TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','APPROVED')),
 sent_at TEXT,
 approved_at TEXT,
 sent_back TEXT,
 entered_offline INTEGER NOT NULL DEFAULT 0 CHECK(entered_offline IN (0,1)),
 made_at TEXT,
 UNIQUE(company_id,reference),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- Why work stopped. days_lost counts calendar days, both ends in, as a delay of
-- the programme does; working_days counts them on the calendar of the project.
CREATE TABLE IF NOT EXISTS site_hindrances (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL,
 site_id TEXT REFERENCES proj_sites(id),
 title TEXT NOT NULL,
 detail TEXT,
 cause TEXT NOT NULL CHECK(cause IN ('CLIENT','OURS','SUBCONTRACTOR','WEATHER','OTHER')),
 party_name TEXT,
 subcontractor_id TEXT REFERENCES ctr_subcontractors(id),
 work_order_id TEXT REFERENCES ctr_work_orders(id),
 activity_id TEXT REFERENCES plan_activities(id),
 wbs_code TEXT,
 location TEXT,
 drawing_refs_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(drawing_refs_json)),
 from_at TEXT NOT NULL,
 to_at TEXT CHECK(to_at IS NULL OR to_at>=from_at),
 days_lost INTEGER,
 working_days INTEGER,
 idle_labour_milli INTEGER NOT NULL DEFAULT 0 CHECK(idle_labour_milli>=0),
 idle_plant_hours_milli INTEGER NOT NULL DEFAULT 0 CHECK(idle_plant_hours_milli>=0),
 idle_cost_paise INTEGER NOT NULL DEFAULT 0 CHECK(idle_cost_paise>=0),
 claim_reference TEXT,
 delay_id TEXT REFERENCES plan_documents(id),
 state TEXT NOT NULL CHECK(state IN ('DRAFT','SUBMITTED','OPEN','CLOSED')),
 sent_back TEXT,
 approved_at TEXT,
 closed_at TEXT,
 entered_offline INTEGER NOT NULL DEFAULT 0 CHECK(entered_offline IN (0,1)),
 made_at TEXT,
 UNIQUE(company_id,reference),
 CHECK((cause='SUBCONTRACTOR')=(subcontractor_id IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- What a person picked on the drawing of a work item for one day. item_version
-- and drawings_json say what it was picked from: when either has moved, the
-- selection is out of date.
CREATE TABLE IF NOT EXISTS site_selections (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 user_id TEXT NOT NULL REFERENCES iam_users(id),
 work_item_id TEXT NOT NULL REFERENCES site_work_items(id),
 day TEXT NOT NULL,
 shift TEXT NOT NULL DEFAULT 'DAY' CHECK(shift IN ('DAY','NIGHT')),
 activity_id TEXT REFERENCES plan_activities(id),
 elements_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(elements_json)),
 item_version INTEGER NOT NULL,
 drawings_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(drawings_json)),
 entered_offline INTEGER NOT NULL DEFAULT 0 CHECK(entered_offline IN (0,1)),
 made_at TEXT,
 UNIQUE(user_id,work_item_id,day,shift),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
-- accrued_paise is the memo that Accounts got for work done and not billed yet;
-- accrual_bill_id is the bill that took it back.
ALTER TABLE site_daily_measures ADD COLUMN sheet_id TEXT REFERENCES site_daily_measure_sheets(id);
ALTER TABLE site_daily_measures ADD COLUMN work_item_id TEXT REFERENCES site_work_items(id);
ALTER TABLE site_daily_measures ADD COLUMN drawing_refs_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE site_daily_measures ADD COLUMN accrued_paise INTEGER NOT NULL DEFAULT 0;
ALTER TABLE site_daily_measures ADD COLUMN accrual_bill_id TEXT REFERENCES ctr_bills(id);
CREATE INDEX IF NOT EXISTS site_options_scope_idx ON site_options(company_id,project_id);
CREATE INDEX IF NOT EXISTS site_options_project_id_idx ON site_options(project_id);
CREATE INDEX IF NOT EXISTS site_work_items_scope_idx ON site_work_items(company_id,project_id);
CREATE INDEX IF NOT EXISTS site_work_items_project_id_idx ON site_work_items(project_id);
CREATE INDEX IF NOT EXISTS site_work_items_site_id_idx ON site_work_items(site_id);
CREATE INDEX IF NOT EXISTS site_work_items_budget_line_id_idx ON site_work_items(budget_line_id);
CREATE INDEX IF NOT EXISTS site_work_items_activity_id_idx ON site_work_items(activity_id);
CREATE INDEX IF NOT EXISTS site_work_items_boq_line_id_idx ON site_work_items(boq_line_id);
CREATE INDEX IF NOT EXISTS site_work_items_work_order_id_idx ON site_work_items(work_order_id);
CREATE INDEX IF NOT EXISTS site_work_items_work_order_item_id_idx ON site_work_items(work_order_item_id);
CREATE INDEX IF NOT EXISTS site_work_items_owner_id_idx ON site_work_items(owner_id);
CREATE INDEX IF NOT EXISTS site_work_items_holder_id_idx ON site_work_items(holder_id);
CREATE INDEX IF NOT EXISTS site_work_items_reviewer_id_idx ON site_work_items(reviewer_id);
CREATE INDEX IF NOT EXISTS site_work_items_supervisor_id_idx ON site_work_items(supervisor_id);
CREATE INDEX IF NOT EXISTS site_work_items_delegated_from_idx ON site_work_items(delegated_from);
CREATE INDEX IF NOT EXISTS site_work_item_events_scope_idx ON site_work_item_events(company_id,project_id);
CREATE INDEX IF NOT EXISTS site_work_item_events_project_id_idx ON site_work_item_events(project_id);
CREATE INDEX IF NOT EXISTS site_work_item_events_actor_id_idx ON site_work_item_events(actor_id);
CREATE INDEX IF NOT EXISTS site_work_item_events_holder_id_idx ON site_work_item_events(holder_id);
CREATE INDEX IF NOT EXISTS site_daily_labour_scope_idx ON site_daily_labour(company_id,project_id);
CREATE INDEX IF NOT EXISTS site_daily_labour_project_id_idx ON site_daily_labour(project_id);
CREATE INDEX IF NOT EXISTS site_daily_labour_site_id_idx ON site_daily_labour(site_id);
CREATE INDEX IF NOT EXISTS site_daily_labour_lines_scope_idx ON site_daily_labour_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS site_daily_labour_lines_project_id_idx ON site_daily_labour_lines(project_id);
CREATE INDEX IF NOT EXISTS site_daily_labour_lines_labour_id_idx ON site_daily_labour_lines(labour_id);
CREATE INDEX IF NOT EXISTS site_daily_labour_lines_subcontractor_id_idx ON site_daily_labour_lines(subcontractor_id);
CREATE INDEX IF NOT EXISTS site_daily_labour_lines_work_order_id_idx ON site_daily_labour_lines(work_order_id);
CREATE INDEX IF NOT EXISTS site_daily_labour_lines_rate_id_idx ON site_daily_labour_lines(rate_id);
CREATE INDEX IF NOT EXISTS site_daily_measure_sheets_scope_idx ON site_daily_measure_sheets(company_id,project_id);
CREATE INDEX IF NOT EXISTS site_daily_measure_sheets_project_id_idx ON site_daily_measure_sheets(project_id);
CREATE INDEX IF NOT EXISTS site_daily_measure_sheets_site_id_idx ON site_daily_measure_sheets(site_id);
CREATE INDEX IF NOT EXISTS site_hindrances_scope_idx ON site_hindrances(company_id,project_id);
CREATE INDEX IF NOT EXISTS site_hindrances_project_id_idx ON site_hindrances(project_id);
CREATE INDEX IF NOT EXISTS site_hindrances_site_id_idx ON site_hindrances(site_id);
CREATE INDEX IF NOT EXISTS site_hindrances_subcontractor_id_idx ON site_hindrances(subcontractor_id);
CREATE INDEX IF NOT EXISTS site_hindrances_work_order_id_idx ON site_hindrances(work_order_id);
CREATE INDEX IF NOT EXISTS site_hindrances_activity_id_idx ON site_hindrances(activity_id);
CREATE INDEX IF NOT EXISTS site_hindrances_delay_id_idx ON site_hindrances(delay_id);
CREATE INDEX IF NOT EXISTS site_selections_scope_idx ON site_selections(company_id,project_id);
CREATE INDEX IF NOT EXISTS site_selections_project_id_idx ON site_selections(project_id);
CREATE INDEX IF NOT EXISTS site_selections_work_item_id_idx ON site_selections(work_item_id);
CREATE INDEX IF NOT EXISTS site_selections_activity_id_idx ON site_selections(activity_id);
CREATE INDEX IF NOT EXISTS site_daily_measures_sheet_id_idx ON site_daily_measures(sheet_id);
CREATE INDEX IF NOT EXISTS site_daily_measures_work_item_id_idx ON site_daily_measures(work_item_id);
CREATE INDEX IF NOT EXISTS site_daily_measures_accrual_bill_id_idx ON site_daily_measures(accrual_bill_id);
CREATE INDEX IF NOT EXISTS site_work_items_due_idx ON site_work_items(project_id,state,due_on);
CREATE INDEX IF NOT EXISTS site_hindrances_state_idx ON site_hindrances(project_id,state,from_at);
-- One value for each level, one paper for each site and day, and one work item
-- for each line of its source.
CREATE UNIQUE INDEX IF NOT EXISTS site_options_key_key ON site_options(company_id,key,coalesce(project_id,'')) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS site_daily_labour_day_key ON site_daily_labour(company_id,project_id,coalesce(site_id,''),day) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS site_daily_measure_sheets_day_key ON site_daily_measure_sheets(company_id,project_id,coalesce(site_id,''),day) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS site_work_items_source_key ON site_work_items(company_id,source,source_id) WHERE deleted_at IS NULL AND source_id IS NOT NULL;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.site.p1901:default:*','ff.site.p1901','default','*',0,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1901:environment:development','ff.site.p1901','environment','development',1,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1901:environment:test','ff.site.p1901','environment','test',1,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1902:default:*','ff.site.p1902','default','*',0,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1902:environment:development','ff.site.p1902','environment','development',1,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1902:environment:test','ff.site.p1902','environment','test',1,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1903:default:*','ff.site.p1903','default','*',0,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1903:environment:development','ff.site.p1903','environment','development',1,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1903:environment:test','ff.site.p1903','environment','test',1,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1904:default:*','ff.site.p1904','default','*',0,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1904:environment:development','ff.site.p1904','environment','development',1,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1904:environment:test','ff.site.p1904','environment','test',1,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1905:default:*','ff.site.p1905','default','*',0,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1905:environment:development','ff.site.p1905','environment','development',1,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1905:environment:test','ff.site.p1905','environment','test',1,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1906:default:*','ff.site.p1906','default','*',0,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1906:environment:development','ff.site.p1906','environment','development',1,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1906:environment:test','ff.site.p1906','environment','test',1,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1907:default:*','ff.site.p1907','default','*',0,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1907:environment:development','ff.site.p1907','environment','development',1,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1907:environment:test','ff.site.p1907','environment','test',1,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1908:default:*','ff.site.p1908','default','*',0,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1908:environment:development','ff.site.p1908','environment','development',1,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1908:environment:test','ff.site.p1908','environment','test',1,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1909:default:*','ff.site.p1909','default','*',0,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1909:environment:development','ff.site.p1909','environment','development',1,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1909:environment:test','ff.site.p1909','environment','test',1,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1910:default:*','ff.site.p1910','default','*',0,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1910:environment:development','ff.site.p1910','environment','development',1,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1910:environment:test','ff.site.p1910','environment','test',1,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1911:default:*','ff.site.p1911','default','*',0,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1911:environment:development','ff.site.p1911','environment','development',1,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration'),
('ff.site.p1911:environment:test','ff.site.p1911','environment','test',1,'20261231109000_site_work','2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
-- Who approves which paper, provisional until Step 24. The maker never checks
-- the own paper: a Site Engineer's measurement goes to the Construction Manager.
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('SITE_DAILY_LABOUR:1','SITE_DAILY_LABOUR',1,'[{"code":"CM","role":"CM","label":"Construction Manager check"}]',1,'2026-12-31','migration','2026-12-31','migration'),
('SITE_DAILY_MEASURES:1','SITE_DAILY_MEASURES',1,'[{"code":"SE","role":"SE","label":"Site Engineer check","when":{"field":"makerRole","except":"SE"},"reason":"maker is the Site Engineer"},{"code":"CM","role":"CM","label":"Construction Manager check","when":{"field":"makerRole","equals":"SE"},"reason":"the Site Engineer checks it"},{"code":"PM","role":"PM","label":"Project Manager","when":{"field":"pmApproval","equals":true},"reason":"The option is switched off"}]',1,'2026-12-31','migration','2026-12-31','migration'),
('SITE_HINDRANCE:1','SITE_HINDRANCE',1,'[{"code":"CM","role":"CM","label":"Construction Manager"}]',1,'2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_signoff_chains(id,report_key,generated_by_role,approved_by_role,authorised_by_role,created_at,created_by,updated_at,updated_by) VALUES ('default-sitework','sitework','SE','CM','PM','2026-12-31','migration','2026-12-31','migration') ON CONFLICT DO NOTHING;
-- The menu, in the order of the work. A page that a later prompt builds shows
-- only when it is there (src/shared/sitePages.js). The older entry stays last.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/site/work','Site work',5,'Site work dashboard','site.workhome.view','site','ff.site.p1902',1,11,'2026-12-31','2026-12-31','migration','migration'),
('/site/desk','Site work',5,'My work desk','site.desk.view','site','ff.site.p1903',1,12,'2026-12-31','2026-12-31','migration','migration'),
('/site/planning','Site work',5,'Daily planning','site.desk.view','site','ff.site.p1903',1,13,'2026-12-31','2026-12-31','migration','migration'),
('/site/requisitions','Site work',5,'Requisitions from site','site.desk.view','site','ff.site.p1904',1,14,'2026-12-31','2026-12-31','migration','migration'),
('/site/labour','Site work',5,'Daily labour','site.labour.view','site','ff.site.p1905',1,15,'2026-12-31','2026-12-31','migration','migration'),
('/site/measure','Site work',5,'Daily measurement','site.dailymeasure.view','site','ff.site.p1906',1,16,'2026-12-31','2026-12-31','migration','migration'),
('/site/hindrances','Site work',5,'Hindrances','site.hindrance.view','site','ff.site.p1907',1,17,'2026-12-31','2026-12-31','migration','migration'),
('/site/dprs','Site work',5,'Daily progress report','site.workhome.view','site','ff.site.p1908',1,18,'2026-12-31','2026-12-31','migration','migration'),
('/site/approvals','Site work',5,'Site work approvals','site.desk.view','site','ff.site.p1909',1,19,'2026-12-31','2026-12-31','migration','migration'),
('/site/reports','Site work',5,'Site work reports','site.report.view','site','ff.site.p1910',1,20,'2026-12-31','2026-12-31','migration','migration'),
('/site/settings','Site work',5,'Site options','site.settings.edit','site','ff.site.p1901',1,21,'2026-12-31','2026-12-31','migration','migration') ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET group_name='Site work',position=40,updated_at='2026-12-31',updated_by='migration' WHERE id='/site';
