-- Group chats of the app, and the alerts of final approvals that are posted in them (ERP-198).
-- The thread of a project stays where it is (msg_media, msg_receipts); its conversation holds what comes new.
CREATE TABLE IF NOT EXISTS msg_conversations (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 kind TEXT NOT NULL CHECK(kind IN ('PROJECT','DEPARTMENT','CUSTOM','RECORD','PERSONAL')),
 title TEXT, department TEXT, owner_id TEXT, subject_type TEXT, subject_id TEXT,
 CHECK((kind='PROJECT')<=(project_id IS NOT NULL)), CHECK((kind='DEPARTMENT')=(department IS NOT NULL)),
 CHECK((kind='PERSONAL')=(owner_id IS NOT NULL)), CHECK((kind='CUSTOM')<=(title IS NOT NULL)),
 CHECK((kind='RECORD')=(subject_id IS NOT NULL)), CHECK((subject_type IS NULL)=(subject_id IS NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS msg_conversations_project_key ON msg_conversations(company_id,project_id) WHERE kind='PROJECT' AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS msg_conversations_department_key ON msg_conversations(company_id,department) WHERE kind='DEPARTMENT' AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS msg_conversations_owner_key ON msg_conversations(company_id,owner_id) WHERE kind='PERSONAL' AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS msg_conversations_subject_key ON msg_conversations(company_id,subject_type,subject_id) WHERE kind='RECORD' AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS msg_conversations_title_key ON msg_conversations(company_id,title) WHERE kind='CUSTOM' AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS msg_conversations_project ON msg_conversations(project_id);
-- The people of a custom group. Who is in the group of a project or of a department is read from the rights and roles of the day.
CREATE TABLE IF NOT EXISTS msg_members (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 conversation_id TEXT NOT NULL REFERENCES msg_conversations(id), user_id TEXT NOT NULL REFERENCES iam_users(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS msg_members_key ON msg_members(conversation_id,user_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS msg_members_user ON msg_members(company_id,user_id);
CREATE INDEX IF NOT EXISTS msg_members_user_id_idx ON msg_members(user_id);
-- A card names its papers only: kind, id, alert and cycle. Its face is read for each reader.
CREATE TABLE IF NOT EXISTS msg_messages (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 conversation_id TEXT NOT NULL REFERENCES msg_conversations(id),
 kind TEXT NOT NULL CHECK(kind IN ('TEXT','CARD','DIGEST')), body TEXT, cards_json TEXT,
 CHECK((kind='TEXT')=(body IS NOT NULL)), CHECK((kind='TEXT')=(cards_json IS NULL))
);
CREATE INDEX IF NOT EXISTS msg_messages_thread ON msg_messages(conversation_id,created_at,id);
CREATE INDEX IF NOT EXISTS msg_messages_company ON msg_messages(company_id,created_at);
-- One row a company. Without it no alert is posted: older approvals never fill the groups.
CREATE TABLE IF NOT EXISTS ntf_approval_settings (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL UNIQUE REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 phone_push INTEGER NOT NULL DEFAULT 0 CHECK(phone_push IN (0,1)),
 heads_keep INTEGER NOT NULL DEFAULT 1 CHECK(heads_keep IN (0,1)),
 evening_at TEXT NOT NULL DEFAULT '18:00', opened_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ntf_approval_events (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 doc_type TEXT NOT NULL, module TEXT NOT NULL, step INTEGER, title TEXT NOT NULL, department TEXT NOT NULL,
 final_act TEXT NOT NULL CHECK(final_act IN ('APPROVED','RELEASED')),
 sensitivity TEXT NOT NULL CHECK(sensitivity IN ('NORMAL','PERSONAL','CONFIDENTIAL')),
 post_rejected INTEGER NOT NULL DEFAULT 0 CHECK(post_rejected IN (0,1)), reason TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS ntf_approval_events_key ON ntf_approval_events(company_id,doc_type) WHERE deleted_at IS NULL;
CREATE TABLE IF NOT EXISTS ntf_approval_routes (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 doc_type TEXT NOT NULL, group_kind TEXT NOT NULL CHECK(group_kind IN ('PROJECT','DEPARTMENT','CUSTOM')),
 department TEXT, conversation_id TEXT REFERENCES msg_conversations(id),
 show_amount INTEGER NOT NULL CHECK(show_amount IN (0,1)),
 mode TEXT NOT NULL CHECK(mode IN ('INSTANT','HOURLY','EVENING')), active_from TEXT NOT NULL,
 CHECK((group_kind='DEPARTMENT')=(department IS NOT NULL)), CHECK((group_kind='CUSTOM')=(conversation_id IS NOT NULL)),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS ntf_approval_routes_key ON ntf_approval_routes(company_id,doc_type,coalesce(project_id,''),group_kind,coalesce(department,conversation_id,'')) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ntf_approval_routes_project ON ntf_approval_routes(project_id);
CREATE INDEX IF NOT EXISTS ntf_approval_routes_conversation_id_idx ON ntf_approval_routes(conversation_id);
-- The queue and its log: one row for each group that an approval is told to. An approval, its cycle and its group
-- make one row only, so a second try never posts twice.
CREATE TABLE IF NOT EXISTS ntf_approval_posts (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 alert_id TEXT REFERENCES ntf_approval_alerts(id), instance_id TEXT NOT NULL REFERENCES wf_instances(id),
 doc_type TEXT NOT NULL, doc_id TEXT NOT NULL, cycle INTEGER NOT NULL, act TEXT NOT NULL CHECK(act IN ('APPROVED','RELEASED','REJECTED')),
 acted_at TEXT NOT NULL, acted_by TEXT NOT NULL, amount_paise INTEGER NOT NULL DEFAULT 0,
 conversation_id TEXT NOT NULL REFERENCES msg_conversations(id), show_amount INTEGER NOT NULL CHECK(show_amount IN (0,1)),
 mode TEXT NOT NULL CHECK(mode IN ('INSTANT','HOURLY','EVENING')), due_at TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'QUEUED' CHECK(state IN ('QUEUED','POSTED','FAILED','MUTED')),
 message_id TEXT REFERENCES msg_messages(id), posted_at TEXT, tries INTEGER NOT NULL DEFAULT 0, failure TEXT,
 muted INTEGER NOT NULL DEFAULT 0 CHECK(muted>=0),
 CHECK((state IN ('POSTED','MUTED'))=(message_id IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS ntf_approval_posts_key ON ntf_approval_posts(company_id,instance_id,cycle,act,conversation_id);
CREATE INDEX IF NOT EXISTS ntf_approval_posts_due ON ntf_approval_posts(company_id,state,due_at);
CREATE INDEX IF NOT EXISTS ntf_approval_posts_log ON ntf_approval_posts(company_id,acted_at,id);
CREATE INDEX IF NOT EXISTS ntf_approval_posts_paper ON ntf_approval_posts(company_id,doc_type,doc_id);
CREATE INDEX IF NOT EXISTS ntf_approval_posts_conversation_id_idx ON ntf_approval_posts(conversation_id);
CREATE INDEX IF NOT EXISTS ntf_approval_posts_message_id_idx ON ntf_approval_posts(message_id);
CREATE INDEX IF NOT EXISTS ntf_approval_posts_alert_id_idx ON ntf_approval_posts(alert_id);
CREATE INDEX IF NOT EXISTS ntf_approval_posts_instance_id_idx ON ntf_approval_posts(instance_id);
CREATE INDEX IF NOT EXISTS ntf_approval_posts_project ON ntf_approval_posts(project_id);
CREATE TABLE IF NOT EXISTS ntf_approval_mutes (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 conversation_id TEXT NOT NULL REFERENCES msg_conversations(id), user_id TEXT NOT NULL REFERENCES iam_users(id),
 mode TEXT NOT NULL CHECK(mode IN ('ON','BELOW','OFF')), below_paise INTEGER CHECK(below_paise>0),
 CHECK((mode='BELOW')=(below_paise IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS ntf_approval_mutes_key ON ntf_approval_mutes(conversation_id,user_id);
CREATE INDEX IF NOT EXISTS ntf_approval_mutes_user ON ntf_approval_mutes(company_id,user_id);
CREATE INDEX IF NOT EXISTS ntf_approval_mutes_user_id_idx ON ntf_approval_mutes(user_id);
CREATE TABLE IF NOT EXISTS ntf_approval_follows (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 user_id TEXT NOT NULL REFERENCES iam_users(id), doc_type TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ntf_approval_follows_key ON ntf_approval_follows(company_id,doc_type,user_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ntf_approval_follows_user_id_idx ON ntf_approval_follows(user_id);
-- Phone messages that wait for a sender. Nothing here sends them, and the switch of the company is Off.
CREATE TABLE IF NOT EXISTS ntf_push_queue (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 post_id TEXT NOT NULL REFERENCES ntf_approval_posts(id), user_id TEXT NOT NULL REFERENCES iam_users(id),
 state TEXT NOT NULL DEFAULT 'WAITING' CHECK(state IN ('WAITING','SENT','FAILED'))
);
CREATE UNIQUE INDEX IF NOT EXISTS ntf_push_queue_key ON ntf_push_queue(post_id,user_id);
CREATE INDEX IF NOT EXISTS ntf_push_queue_state ON ntf_push_queue(company_id,state,created_at);
CREATE INDEX IF NOT EXISTS ntf_push_queue_user_id_idx ON ntf_push_queue(user_id);
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/settings/approval-alerts','Administration',19,'Approval alerts','ntf.approval.admin','settings','ff.fin.p2357',1,60,'2027-01-04','2027-01-04','migration','migration'),
('/approvals','Administration',19,'Approval','ntf.approval.view','folder','ff.fin.p2357',0,61,'2027-01-04','2027-01-04','migration','migration') ON CONFLICT DO NOTHING;
