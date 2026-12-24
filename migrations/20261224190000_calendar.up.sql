-- ERP-015: one calendar. States, government holiday lists, company holidays,
-- weekly offs, PIN codes and the sources of the lists.
CREATE TABLE IF NOT EXISTS core_states (
 id TEXT PRIMARY KEY, company_id TEXT REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('STATE','UT')),
 position INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS core_states_company ON core_states(company_id);
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('MP','MP','Madhya Pradesh','STATE',1,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('AN','AN','Andaman and Nicobar Islands','UT',2,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('AP','AP','Andhra Pradesh','STATE',3,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('AR','AR','Arunachal Pradesh','STATE',4,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('AS','AS','Assam','STATE',5,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('BR','BR','Bihar','STATE',6,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('CH','CH','Chandigarh','UT',7,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('CG','CG','Chhattisgarh','STATE',8,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('DH','DH','Dadra and Nagar Haveli and Daman and Diu','UT',9,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('DL','DL','Delhi','UT',10,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('GA','GA','Goa','STATE',11,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('GJ','GJ','Gujarat','STATE',12,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('HR','HR','Haryana','STATE',13,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('HP','HP','Himachal Pradesh','STATE',14,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('JK','JK','Jammu and Kashmir','UT',15,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('JH','JH','Jharkhand','STATE',16,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('KA','KA','Karnataka','STATE',17,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('KL','KL','Kerala','STATE',18,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('LA','LA','Ladakh','UT',19,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('LD','LD','Lakshadweep','UT',20,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('MH','MH','Maharashtra','STATE',21,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('MN','MN','Manipur','STATE',22,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('ML','ML','Meghalaya','STATE',23,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('MZ','MZ','Mizoram','STATE',24,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('NL','NL','Nagaland','STATE',25,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('OD','OD','Odisha','STATE',26,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('PY','PY','Puducherry','UT',27,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('PB','PB','Punjab','STATE',28,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('RJ','RJ','Rajasthan','STATE',29,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('SK','SK','Sikkim','STATE',30,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('TN','TN','Tamil Nadu','STATE',31,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('TS','TS','Telangana','STATE',32,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('TR','TR','Tripura','STATE',33,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('UP','UP','Uttar Pradesh','STATE',34,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('UK','UK','Uttarakhand','STATE',35,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_states(id,code,name,kind,position,created_at,created_by,updated_at,updated_by) VALUES('WB','WB','West Bengal','STATE',36,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
ALTER TABLE proj_projects ADD COLUMN pin_code TEXT;
ALTER TABLE proj_projects ADD COLUMN state_code TEXT;
ALTER TABLE proj_projects ADD COLUMN state_source TEXT CHECK(state_source IN ('PIN','HAND'));
ALTER TABLE proj_sites ADD COLUMN pin_code TEXT;
ALTER TABLE proj_sites ADD COLUMN state_code TEXT;
ALTER TABLE proj_sites ADD COLUMN state_source TEXT CHECK(state_source IN ('PIN','HAND'));
-- state_code is empty for the list of the central government.
CREATE TABLE IF NOT EXISTS core_state_holidays (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 state_code TEXT NOT NULL DEFAULT '', holiday_year INTEGER NOT NULL, holiday_on TEXT NOT NULL,
 name_en TEXT NOT NULL, name_te TEXT, name_hi TEXT,
 kind TEXT NOT NULL CHECK(kind IN ('NATIONAL','GENERAL','OPTIONAL','CENTRAL')),
 moon INTEGER NOT NULL DEFAULT 0 CHECK(moon IN (0,1)), note TEXT,
 source_title TEXT NOT NULL, source_ref TEXT,
 origin TEXT NOT NULL CHECK(origin IN ('SEED','MANUAL','EXCEL','SERVICE')),
 edited INTEGER NOT NULL DEFAULT 0 CHECK(edited IN (0,1)),
 proposed_on TEXT, proposed_source TEXT,
 verified_by TEXT, verified_at TEXT,
 UNIQUE(company_id,state_code,holiday_year,holiday_on,name_en)
);
-- scope_id is empty for the whole company.
CREATE TABLE IF NOT EXISTS core_company_holidays (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 scope TEXT NOT NULL CHECK(scope IN ('COMPANY','STATE','PROJECT','SITE')), scope_id TEXT NOT NULL DEFAULT '',
 holiday_on TEXT NOT NULL, name TEXT NOT NULL, name_te TEXT,
 decision TEXT NOT NULL CHECK(decision IN ('HOLIDAY','WORKING')),
 sites_work INTEGER NOT NULL DEFAULT 0 CHECK(sites_work IN (0,1)),
 state TEXT NOT NULL CHECK(state IN ('Draft','Submitted','Approved','Withdrawn')),
 reason TEXT, batch_id TEXT, note TEXT, replaced_by TEXT, approved_at TEXT
);
CREATE INDEX IF NOT EXISTS core_company_holidays_day ON core_company_holidays(company_id,holiday_on);
CREATE INDEX IF NOT EXISTS core_company_holidays_batch ON core_company_holidays(batch_id);
CREATE TABLE IF NOT EXISTS core_work_weeks (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 scope TEXT NOT NULL CHECK(scope IN ('COMPANY','STATE','PROJECT','SITE')), scope_id TEXT NOT NULL DEFAULT '',
 off_days TEXT NOT NULL, from_on TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('Draft','Submitted','Approved','Withdrawn')),
 reason TEXT, batch_id TEXT, approved_at TEXT
);
CREATE INDEX IF NOT EXISTS core_work_weeks_scope ON core_work_weeks(company_id,scope,scope_id,from_on);
CREATE INDEX IF NOT EXISTS core_work_weeks_batch ON core_work_weeks(batch_id);
CREATE TABLE IF NOT EXISTS core_holiday_sources (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 state_code TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('SERVICE','OFFICIAL_PAGE')),
 address TEXT, enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
 checked_at TEXT, result TEXT, seen TEXT,
 UNIQUE(company_id,state_code,kind)
);
-- The All India Pincode Directory. A PIN of two states has two rows.
CREATE TABLE IF NOT EXISTS core_pincodes (
 id TEXT PRIMARY KEY, company_id TEXT REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 pin_code TEXT NOT NULL, district TEXT NOT NULL, state_code TEXT NOT NULL REFERENCES core_states(code),
 UNIQUE(pin_code,state_code,district)
);
CREATE INDEX IF NOT EXISTS core_pincodes_company ON core_pincodes(company_id);
CREATE INDEX IF NOT EXISTS core_pincodes_state ON core_pincodes(state_code);
-- The working days a submitted leave counts. Older leave keeps every calendar day.
ALTER TABLE hr_requests ADD COLUMN counted_on TEXT;
ALTER TABLE hr_leave_rules ADD COLUMN count_off_days INTEGER NOT NULL DEFAULT 0 CHECK(count_off_days IN (0,1));
-- The old project lists were the company's own holidays.
INSERT INTO core_company_holidays(id,company_id,scope,scope_id,holiday_on,name,decision,state,note,approved_at,created_at,created_by,updated_at,updated_by)
SELECT 'old:'||id,company_id,'PROJECT',project_id,holiday_on,name,'HOLIDAY','Approved','from the old holiday list',updated_at,created_at,created_by,updated_at,updated_by
FROM core_holidays WHERE deleted_at IS NULL ON CONFLICT DO NOTHING;
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES('CORE_HOLIDAY:1','CORE_HOLIDAY',1,'[{"code":"DIR","role":"DIR","label":"Director"}]',1,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES('ff.core.calendar:default:*','ff.core.calendar','default','*',0,'20261224190000_calendar','2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES('ff.core.calendar:environment:development','ff.core.calendar','environment','development',1,'20261224190000_calendar','2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES('ff.core.calendar:environment:test','ff.core.calendar','environment','test',1,'20261224190000_calendar','2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,position,label,permission,icon,flag,menu,created_at,created_by,updated_at,updated_by) VALUES('/calendar','My Work',1,8,'Calendar','core.calendar.view','calendar','ff.core.calendar',1,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
INSERT INTO ui_navigation_entries(id,group_name,group_order,position,label,permission,icon,flag,menu,created_at,created_by,updated_at,updated_by) VALUES('/admin/company-holidays','Administration',19,32,'Company holidays','core.company_holiday.declare','calendar','ff.core.calendar',1,'2026-12-24','migration','2026-12-24','migration') ON CONFLICT DO NOTHING;
UPDATE ui_navigation_entries SET label='State holiday lists',flag='ff.core.calendar' WHERE id='/admin/holidays';
