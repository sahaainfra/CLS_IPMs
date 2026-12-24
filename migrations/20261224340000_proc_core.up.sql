-- Procurement: plans, indents, approved vendors, quotations, comparisons, orders and follow-up.
-- Money in paise, quantities in thousandths. Every document belongs to one project.
CREATE TABLE IF NOT EXISTS proc_purchase_plans (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL, month TEXT NOT NULL, material_plan_id TEXT REFERENCES plan_material_plans(id),
 budget_id TEXT REFERENCES bud_documents(id), state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED')),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS proc_indents (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL, raised_by TEXT NOT NULL REFERENCES iam_users(id), need_by TEXT NOT NULL, purpose TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED','CLOSED')),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS proc_lead_days (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 item_id TEXT REFERENCES mdm_items(id), category_code TEXT, days INTEGER NOT NULL CHECK(days BETWEEN 0 AND 730),
 CHECK((item_id IS NULL)<>(category_code IS NULL))
);
CREATE TABLE IF NOT EXISTS proc_vendor_categories (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 partner_id TEXT NOT NULL REFERENCES mdm_catalog(id), category_code TEXT NOT NULL,
 approved_by TEXT NOT NULL REFERENCES iam_users(id), valid_to TEXT, state TEXT NOT NULL DEFAULT 'APPROVED' CHECK(state IN ('APPROVED','ON_HOLD','ENDED'))
);
CREATE TABLE IF NOT EXISTS proc_rfqs (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'MATERIAL' CHECK(kind IN ('MATERIAL','HIRE','SERVICE','WORK')),
 closes_on TEXT, note TEXT, state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SENT','CLOSED','CANCELLED')),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS proc_comparisons (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL, rfq_id TEXT NOT NULL REFERENCES proc_rfqs(id), amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED')),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS proc_orders (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 reference TEXT NOT NULL, type TEXT NOT NULL CHECK(type IN ('PO','HIRE','SERVICE','OPENING')),
 vendor_id TEXT NOT NULL REFERENCES mdm_catalog(id), comparison_id TEXT REFERENCES proc_comparisons(id),
 ordered_on TEXT, payment_term_id TEXT REFERENCES mdm_payment_terms(id), delivery_term TEXT, price_basis TEXT, supply_state TEXT,
 route TEXT NOT NULL CHECK(route IN ('PROC_ORDER','PROC_RELEASE','PROC_OPENING')), revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
 amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED','RETURNED','REJECTED','WITHDRAWN','APPROVED','ISSUED','CLOSED','CANCELLED')),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS proc_purchase_plan_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 plan_id TEXT NOT NULL REFERENCES proc_purchase_plans(id),
 wbs_code TEXT NOT NULL, budget_line_id TEXT REFERENCES bud_lines(id), item_id TEXT REFERENCES mdm_items(id),
 description TEXT, cost_code TEXT, quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0), unit TEXT NOT NULL,
 need_by TEXT NOT NULL, lead_days INTEGER NOT NULL DEFAULT 0 CHECK(lead_days>=0), order_by TEXT, gate_result TEXT, gate_words TEXT,
 state TEXT NOT NULL DEFAULT 'TO_INDENT' CHECK(state IN ('TO_INDENT','INDENTED','ORDERED','BLOCKED','NOT_IN_BUDGET','WAITING_ITEM_CODE')),
 indent_id TEXT REFERENCES proc_indents(id), order_id TEXT REFERENCES proc_orders(id),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS proc_indent_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 indent_id TEXT NOT NULL REFERENCES proc_indents(id), plan_line_id TEXT REFERENCES proc_purchase_plan_lines(id),
 wbs_code TEXT NOT NULL, budget_line_id TEXT REFERENCES bud_lines(id), item_id TEXT REFERENCES mdm_items(id),
 description TEXT, cost_code TEXT, quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0), unit TEXT NOT NULL,
 budget_rate_paise INTEGER NOT NULL DEFAULT 0 CHECK(budget_rate_paise>=0), amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paise>=0),
 gate_result TEXT, gate_words TEXT, ordered_milli INTEGER NOT NULL DEFAULT 0 CHECK(ordered_milli>=0),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS proc_rfq_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 rfq_id TEXT NOT NULL REFERENCES proc_rfqs(id), indent_line_id TEXT REFERENCES proc_indent_lines(id), item_id TEXT REFERENCES mdm_items(id),
 description TEXT, quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0), unit TEXT NOT NULL,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS proc_rfq_vendors (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 rfq_id TEXT NOT NULL REFERENCES proc_rfqs(id), vendor_id TEXT NOT NULL REFERENCES mdm_catalog(id), sent_on TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS proc_quotes (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 rfq_id TEXT NOT NULL REFERENCES proc_rfqs(id), vendor_id TEXT NOT NULL REFERENCES mdm_catalog(id), quoted_on TEXT NOT NULL, valid_to TEXT,
 payment_term_id TEXT REFERENCES mdm_payment_terms(id), delivery_days INTEGER CHECK(delivery_days>=0), note TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS proc_quote_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 quote_id TEXT NOT NULL REFERENCES proc_quotes(id), rfq_line_id TEXT NOT NULL REFERENCES proc_rfq_lines(id), rate_paise INTEGER NOT NULL CHECK(rate_paise>=0),
 freight_paise INTEGER NOT NULL DEFAULT 0 CHECK(freight_paise>=0), other_paise INTEGER NOT NULL DEFAULT 0 CHECK(other_paise>=0),
 gst_code TEXT, landed_paise INTEGER NOT NULL CHECK(landed_paise>=0),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS proc_comparison_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 comparison_id TEXT NOT NULL REFERENCES proc_comparisons(id), rfq_line_id TEXT NOT NULL REFERENCES proc_rfq_lines(id),
 quote_line_id TEXT NOT NULL REFERENCES proc_quote_lines(id), quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0), rank INTEGER NOT NULL CHECK(rank>0), reason TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS proc_order_lines (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 order_id TEXT NOT NULL REFERENCES proc_orders(id), position INTEGER NOT NULL DEFAULT 0, indent_line_id TEXT REFERENCES proc_indent_lines(id),
 wbs_code TEXT NOT NULL, budget_line_id TEXT REFERENCES bud_lines(id), item_id TEXT REFERENCES mdm_items(id),
 description TEXT, cost_code TEXT, quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0), unit TEXT NOT NULL,
 rate_paise INTEGER NOT NULL CHECK(rate_paise>=0), taxable_paise INTEGER NOT NULL CHECK(taxable_paise>=0), gst_code TEXT,
 cgst_paise INTEGER NOT NULL DEFAULT 0 CHECK(cgst_paise>=0), sgst_paise INTEGER NOT NULL DEFAULT 0 CHECK(sgst_paise>=0), igst_paise INTEGER NOT NULL DEFAULT 0 CHECK(igst_paise>=0),
 received_milli INTEGER NOT NULL DEFAULT 0 CHECK(received_milli>=0), billed_milli INTEGER NOT NULL DEFAULT 0 CHECK(billed_milli>=0),
 hire_from TEXT, hire_to TEXT, hire_unit TEXT, hire_terms TEXT, event_id TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS proc_order_schedules (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 order_line_id TEXT NOT NULL REFERENCES proc_order_lines(id), due_on TEXT NOT NULL, quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0),
 vendor_milli INTEGER NOT NULL DEFAULT 0 CHECK(vendor_milli>=0), received_milli INTEGER NOT NULL DEFAULT 0 CHECK(received_milli>=0),
 state TEXT NOT NULL DEFAULT 'OPEN' CHECK(state IN ('OPEN','PART','RECEIVED','CLOSED','CANCELLED')),
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE TABLE IF NOT EXISTS proc_followups (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id), project_id TEXT NOT NULL,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 order_id TEXT NOT NULL REFERENCES proc_orders(id), schedule_id TEXT REFERENCES proc_order_schedules(id), followed_on TEXT NOT NULL,
 followed_by TEXT NOT NULL REFERENCES iam_users(id), note TEXT NOT NULL, promised_on TEXT,
 FOREIGN KEY(company_id,project_id) REFERENCES proj_projects(company_id,code)
);
CREATE INDEX IF NOT EXISTS proc_purchase_plans_company_id_project_id_idx ON proc_purchase_plans(company_id,project_id);
CREATE INDEX IF NOT EXISTS proc_purchase_plans_project_id_idx ON proc_purchase_plans(project_id);
CREATE UNIQUE INDEX IF NOT EXISTS proc_purchase_plans_company_id_reference_key ON proc_purchase_plans(company_id,reference) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS proc_purchase_plans_material_plan_id_idx ON proc_purchase_plans(material_plan_id);
CREATE INDEX IF NOT EXISTS proc_purchase_plans_budget_id_idx ON proc_purchase_plans(budget_id);
CREATE INDEX IF NOT EXISTS proc_indents_company_id_project_id_idx ON proc_indents(company_id,project_id);
CREATE INDEX IF NOT EXISTS proc_indents_project_id_idx ON proc_indents(project_id);
CREATE UNIQUE INDEX IF NOT EXISTS proc_indents_company_id_reference_key ON proc_indents(company_id,reference) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS proc_indents_raised_by_idx ON proc_indents(raised_by);
CREATE INDEX IF NOT EXISTS proc_lead_days_company_id_idx ON proc_lead_days(company_id);
CREATE INDEX IF NOT EXISTS proc_lead_days_item_id_idx ON proc_lead_days(item_id);
CREATE UNIQUE INDEX IF NOT EXISTS proc_vendor_categories_partner_id_category_code_key ON proc_vendor_categories(partner_id,category_code) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS proc_vendor_categories_company_id_idx ON proc_vendor_categories(company_id);
CREATE INDEX IF NOT EXISTS proc_vendor_categories_approved_by_idx ON proc_vendor_categories(approved_by);
CREATE INDEX IF NOT EXISTS proc_rfqs_company_id_project_id_idx ON proc_rfqs(company_id,project_id);
CREATE INDEX IF NOT EXISTS proc_rfqs_project_id_idx ON proc_rfqs(project_id);
CREATE UNIQUE INDEX IF NOT EXISTS proc_rfqs_company_id_reference_key ON proc_rfqs(company_id,reference) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS proc_comparisons_company_id_project_id_idx ON proc_comparisons(company_id,project_id);
CREATE INDEX IF NOT EXISTS proc_comparisons_project_id_idx ON proc_comparisons(project_id);
CREATE UNIQUE INDEX IF NOT EXISTS proc_comparisons_company_id_reference_key ON proc_comparisons(company_id,reference) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS proc_comparisons_rfq_id_idx ON proc_comparisons(rfq_id);
CREATE INDEX IF NOT EXISTS proc_orders_company_id_project_id_idx ON proc_orders(company_id,project_id);
CREATE INDEX IF NOT EXISTS proc_orders_project_id_idx ON proc_orders(project_id);
CREATE UNIQUE INDEX IF NOT EXISTS proc_orders_company_id_reference_key ON proc_orders(company_id,reference) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS proc_orders_vendor_id_idx ON proc_orders(vendor_id);
CREATE INDEX IF NOT EXISTS proc_orders_comparison_id_idx ON proc_orders(comparison_id);
CREATE INDEX IF NOT EXISTS proc_orders_payment_term_id_idx ON proc_orders(payment_term_id);
CREATE INDEX IF NOT EXISTS proc_purchase_plan_lines_company_id_project_id_idx ON proc_purchase_plan_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS proc_purchase_plan_lines_project_id_idx ON proc_purchase_plan_lines(project_id);
CREATE INDEX IF NOT EXISTS proc_purchase_plan_lines_plan_id_idx ON proc_purchase_plan_lines(plan_id);
CREATE INDEX IF NOT EXISTS proc_purchase_plan_lines_budget_line_id_idx ON proc_purchase_plan_lines(budget_line_id);
CREATE INDEX IF NOT EXISTS proc_purchase_plan_lines_item_id_idx ON proc_purchase_plan_lines(item_id);
CREATE INDEX IF NOT EXISTS proc_purchase_plan_lines_indent_id_idx ON proc_purchase_plan_lines(indent_id);
CREATE INDEX IF NOT EXISTS proc_purchase_plan_lines_order_id_idx ON proc_purchase_plan_lines(order_id);
CREATE INDEX IF NOT EXISTS proc_indent_lines_company_id_project_id_idx ON proc_indent_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS proc_indent_lines_project_id_idx ON proc_indent_lines(project_id);
CREATE INDEX IF NOT EXISTS proc_indent_lines_indent_id_idx ON proc_indent_lines(indent_id);
CREATE INDEX IF NOT EXISTS proc_indent_lines_plan_line_id_idx ON proc_indent_lines(plan_line_id);
CREATE INDEX IF NOT EXISTS proc_indent_lines_budget_line_id_idx ON proc_indent_lines(budget_line_id);
CREATE INDEX IF NOT EXISTS proc_indent_lines_item_id_idx ON proc_indent_lines(item_id);
CREATE INDEX IF NOT EXISTS proc_rfq_lines_company_id_project_id_idx ON proc_rfq_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS proc_rfq_lines_project_id_idx ON proc_rfq_lines(project_id);
CREATE INDEX IF NOT EXISTS proc_rfq_lines_rfq_id_idx ON proc_rfq_lines(rfq_id);
CREATE INDEX IF NOT EXISTS proc_rfq_lines_indent_line_id_idx ON proc_rfq_lines(indent_line_id);
CREATE INDEX IF NOT EXISTS proc_rfq_lines_item_id_idx ON proc_rfq_lines(item_id);
CREATE INDEX IF NOT EXISTS proc_rfq_vendors_company_id_project_id_idx ON proc_rfq_vendors(company_id,project_id);
CREATE INDEX IF NOT EXISTS proc_rfq_vendors_project_id_idx ON proc_rfq_vendors(project_id);
CREATE UNIQUE INDEX IF NOT EXISTS proc_rfq_vendors_rfq_id_vendor_id_key ON proc_rfq_vendors(rfq_id,vendor_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS proc_rfq_vendors_vendor_id_idx ON proc_rfq_vendors(vendor_id);
CREATE INDEX IF NOT EXISTS proc_quotes_company_id_project_id_idx ON proc_quotes(company_id,project_id);
CREATE INDEX IF NOT EXISTS proc_quotes_project_id_idx ON proc_quotes(project_id);
CREATE UNIQUE INDEX IF NOT EXISTS proc_quotes_rfq_id_vendor_id_key ON proc_quotes(rfq_id,vendor_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS proc_quotes_vendor_id_idx ON proc_quotes(vendor_id);
CREATE INDEX IF NOT EXISTS proc_quotes_payment_term_id_idx ON proc_quotes(payment_term_id);
CREATE INDEX IF NOT EXISTS proc_quote_lines_company_id_project_id_idx ON proc_quote_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS proc_quote_lines_project_id_idx ON proc_quote_lines(project_id);
CREATE UNIQUE INDEX IF NOT EXISTS proc_quote_lines_quote_id_rfq_line_id_key ON proc_quote_lines(quote_id,rfq_line_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS proc_quote_lines_rfq_line_id_idx ON proc_quote_lines(rfq_line_id);
CREATE INDEX IF NOT EXISTS proc_comparison_lines_company_id_project_id_idx ON proc_comparison_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS proc_comparison_lines_project_id_idx ON proc_comparison_lines(project_id);
CREATE INDEX IF NOT EXISTS proc_comparison_lines_comparison_id_idx ON proc_comparison_lines(comparison_id);
CREATE INDEX IF NOT EXISTS proc_comparison_lines_rfq_line_id_idx ON proc_comparison_lines(rfq_line_id);
CREATE INDEX IF NOT EXISTS proc_comparison_lines_quote_line_id_idx ON proc_comparison_lines(quote_line_id);
CREATE INDEX IF NOT EXISTS proc_order_lines_company_id_project_id_idx ON proc_order_lines(company_id,project_id);
CREATE INDEX IF NOT EXISTS proc_order_lines_project_id_idx ON proc_order_lines(project_id);
CREATE INDEX IF NOT EXISTS proc_order_lines_order_id_idx ON proc_order_lines(order_id);
CREATE INDEX IF NOT EXISTS proc_order_lines_indent_line_id_idx ON proc_order_lines(indent_line_id);
CREATE INDEX IF NOT EXISTS proc_order_lines_budget_line_id_idx ON proc_order_lines(budget_line_id);
CREATE INDEX IF NOT EXISTS proc_order_lines_item_id_idx ON proc_order_lines(item_id);
CREATE INDEX IF NOT EXISTS proc_order_schedules_company_id_project_id_idx ON proc_order_schedules(company_id,project_id);
CREATE INDEX IF NOT EXISTS proc_order_schedules_project_id_idx ON proc_order_schedules(project_id);
CREATE INDEX IF NOT EXISTS proc_order_schedules_order_line_id_idx ON proc_order_schedules(order_line_id);
CREATE INDEX IF NOT EXISTS proc_followups_company_id_project_id_idx ON proc_followups(company_id,project_id);
CREATE INDEX IF NOT EXISTS proc_followups_project_id_idx ON proc_followups(project_id);
CREATE INDEX IF NOT EXISTS proc_followups_order_id_idx ON proc_followups(order_id);
CREATE INDEX IF NOT EXISTS proc_followups_schedule_id_idx ON proc_followups(schedule_id);
CREATE INDEX IF NOT EXISTS proc_followups_followed_by_idx ON proc_followups(followed_by);
INSERT INTO core_feature_flags(id,flag,scope,target,enabled,origin,created_at,created_by,updated_at,updated_by) VALUES
('ff.proc.p1501:default:*','ff.proc.p1501','default','*',0,'20261224340000_proc_core','2026-12-24','migration','2026-12-24','migration'),
('ff.proc.p1501:environment:development','ff.proc.p1501','environment','development',1,'20261224340000_proc_core','2026-12-24','migration','2026-12-24','migration'),
('ff.proc.p1501:environment:test','ff.proc.p1501','environment','test',1,'20261224340000_proc_core','2026-12-24','migration','2026-12-24','migration'),
('ff.proc.p1502:default:*','ff.proc.p1502','default','*',0,'20261224340000_proc_core','2026-12-24','migration','2026-12-24','migration'),
('ff.proc.p1502:environment:development','ff.proc.p1502','environment','development',1,'20261224340000_proc_core','2026-12-24','migration','2026-12-24','migration'),
('ff.proc.p1502:environment:test','ff.proc.p1502','environment','test',1,'20261224340000_proc_core','2026-12-24','migration','2026-12-24','migration'),
('ff.proc.p1503:default:*','ff.proc.p1503','default','*',0,'20261224340000_proc_core','2026-12-24','migration','2026-12-24','migration'),
('ff.proc.p1503:environment:development','ff.proc.p1503','environment','development',1,'20261224340000_proc_core','2026-12-24','migration','2026-12-24','migration'),
('ff.proc.p1503:environment:test','ff.proc.p1503','environment','test',1,'20261224340000_proc_core','2026-12-24','migration','2026-12-24','migration'),
('ff.proc.p1504:default:*','ff.proc.p1504','default','*',0,'20261224340000_proc_core','2026-12-24','migration','2026-12-24','migration'),
('ff.proc.p1504:environment:development','ff.proc.p1504','environment','development',1,'20261224340000_proc_core','2026-12-24','migration','2026-12-24','migration'),
('ff.proc.p1504:environment:test','ff.proc.p1504','environment','test',1,'20261224340000_proc_core','2026-12-24','migration','2026-12-24','migration'),
('ff.proc.p1505:default:*','ff.proc.p1505','default','*',0,'20261224340000_proc_core','2026-12-24','migration','2026-12-24','migration'),
('ff.proc.p1505:environment:development','ff.proc.p1505','environment','development',1,'20261224340000_proc_core','2026-12-24','migration','2026-12-24','migration'),
('ff.proc.p1505:environment:test','ff.proc.p1505','environment','test',1,'20261224340000_proc_core','2026-12-24','migration','2026-12-24','migration')
ON CONFLICT DO NOTHING;
-- Approval chains, provisional until Step 24.
INSERT INTO wf_definitions(id,chain,revision,steps,active,created_at,created_by,updated_at,updated_by) VALUES
('PROC_PLAN:1','PROC_PLAN',1,'[{"code":"PROCMGR","role":"PROCMGR","label":"Procurement Manager","when":{"field":"makerRole","except":"PROCMGR"},"reason":"maker is the Procurement Manager"},{"code":"PM","role":"PM","label":"Project Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance","when":{"field":"money","equals":true},"reason":"nothing is committed"}]',1,'2026-12-24','migration','2026-12-24','migration'),
('PROC_INDENT:1','PROC_INDENT',1,'[{"code":"PM","role":"PM","label":"Project Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance"}]',1,'2026-12-24','migration','2026-12-24','migration'),
('PROC_ORDER:1','PROC_ORDER',1,'[{"code":"PROCMGR","role":"PROCMGR","label":"Procurement Manager","when":{"field":"makerRole","except":"PROCMGR"},"reason":"maker is the Procurement Manager"},{"code":"PM","role":"PM","label":"Project Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance"},{"code":"PD","role":"PD","label":"Project Director","when":{"field":"amount","min":250000000},"reason":"Below ₹25 lakh"},{"code":"DIR","role":"DIR","label":"Director","when":{"field":"amount","min":5000000000},"reason":"Below ₹5 crore"}]',1,'2026-12-24','migration','2026-12-24','migration'),
('PROC_RELEASE:1','PROC_RELEASE',1,'[{"code":"PROCMGR","role":"PROCMGR","label":"Procurement Manager","when":{"field":"makerRole","except":"PROCMGR"},"reason":"maker is the Procurement Manager"},{"code":"FIN","role":"ACCMGR","label":"Finance"}]',1,'2026-12-24','migration','2026-12-24','migration'),
('PROC_OPENING:1','PROC_OPENING',1,'[{"code":"FIN","role":"ACCMGR","label":"Finance"},{"code":"PD","role":"PD","label":"Project Director"}]',1,'2026-12-24','migration','2026-12-24','migration')
ON CONFLICT DO NOTHING;
-- The menu. A page is added to it by the prompt that builds it.
INSERT INTO ui_navigation_entries(id,group_name,group_order,label,permission,icon,flag,menu,position,created_at,updated_at,created_by,updated_by) VALUES
('/proc/opening-orders','Procurement',13,'Orders placed before the ERP','proc.opening.import','folder','ff.proc.p1501',1,31,'2026-12-24','2026-12-24','migration','migration')
ON CONFLICT DO NOTHING;
