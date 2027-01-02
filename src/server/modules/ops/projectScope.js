// How a project backup treats every table of the database.
//
//   project  has a project column: only the rows of that project
//   child    belongs to a project through a parent row: [parent, column]
//   shared   a master that project rows point to: only the rows pointed to
//   secret   never taken
//   company  stays in the company backup only
//
// A table with a project_id column counts as "project" without an entry.
// Every other new table needs one line here (tests/project-backup.test.js).
const child = (parent, on = "id", more = {}) => ({
  kind: "child",
  parent,
  on,
  ...more,
});
const shared = (more = {}) => ({ kind: "shared", ...more });
const project = (more = {}) => ({ kind: "project", ...more });
const list = (kind, names) =>
  Object.fromEntries(
    names
      .trim()
      .split(/\s+/)
      .map((n) => [n, { kind }]),
  );

export const scope = {
  // Shuttering: an own item belongs to the company and goes with the rows that
  // name it. Every other table has its project.
  shut_items: shared(),
  ctr_subcontractor_requests: project(),
  ctr_wo_revisions: project(),
  ctr_sub_guarantees: project(),
  ctr_defect_parts: project(),
  ctr_material_links: project(),
  ctr_material_claims: project(),
  ctr_return_requests: project(),
  ctr_measurement_books: project(),
  site_daily_measures: project(),
  site_work_items: project(),
  site_work_item_events: project(),
  site_daily_labour: project(),
  site_daily_labour_lines: project(),
  site_daily_measure_sheets: project(),
  plan_quantity_progress: project(),
  site_hindrances: project(),
  site_hindrance_works: project(),
  site_hindrance_idle: project(),
  site_selections: project(),
  site_quantity_sheets: project(),
  site_quantity_lines: project(),
  site_dprs: project(),
  site_dpr_work: project(),
  site_dpr_labour: project(),
  site_dpr_materials: project(),
  site_dpr_equipment: project(),
  site_dpr_photos: project(),
  site_dpr_notes: project(),
  site_productivity_norms: project(),
  site_productivity_machines: project(),
  inv_requisition_elements: project(),
  rmc_request_elements: project(),
  qa_ncrs: project(),
  qa_itps: project(),
  qa_planned_points: project(),
  qa_inspection_requests: project(),
  qa_request_lines: project(),
  qa_inspections: project(),
  qa_inspection_answers: project(),
  qa_pour_cards: project(),
  qa_pour_card_points: project(),
  qa_cube_samples: project(),
  qa_cube_tests: project(),
  qa_test_requests: project(),
  qa_request_quantities: project(),
  qa_request_comments: project(),
  qa_request_decisions: project(),
  qa_test_plans: project(),
  qa_material_lots: project(),
  qa_tests: project(),
  qa_lab_equipment: project(),
  qa_line_settings: project(),
  qa_handovers: project(),
  qa_day_orders: project(),
  qa_ncr_costs: project(),
  qa_capa_actions: project(),
  qa_ncr_comments: project(),
  qa_cube_labels: project(),
  qa_pour_weather: project(),
  qa_curing_days: project(),
  qa_audits: project(),
  qa_audit_parts: project(),
  qa_audit_findings: project(),
  qa_contract_rules: project(),
  qa_register_copies: project(),
  qa_witness_notices: project(),
  qa_witnesses: project(),
  qa_external_samples: project(),
  qa_external_tests: project(),
  qa_tpqa_visits: project(),
  qa_tpqa_findings: project(),
  qa_method_statements: project(),
  qa_waivers: project(),
  hse_plans: project(),
  hse_hira: project(),
  hse_jsa: project(),
  hse_workers: project(),
  hse_inductions: project(),
  hse_medical_records: project(),
  hse_worker_certs: project(),
  hse_toolbox_talks: project(),
  hse_toolbox_topics: project(),
  hse_induction_contents: project(),
  hse_induction_sessions: project(),
  hse_induction_bookings: project(),
  hse_gate_scans: project(),
  hse_labour_documents: project(),
  hse_jsa_crew: project(),
  hse_ppe_items: project(),
  hse_ppe_kits: project(),
  hse_ppe_issues: project(),
  hse_ppe_recoveries: project(),
  hse_incidents: project(),
  hse_incident_actions: project(),
  hse_permits: project(),
  hse_permit_workers: project(),
  hse_permit_extensions: project(),
  hse_man_hours: project(),
  hse_gate_log: project(),
  hse_scaffolds: project(),
  hse_equipment: project(),
  hse_inspections: project(),
  hse_inspection_schedules: project(),
  hse_client_inspections: project(),
  hse_client_findings: project(),
  hse_contract_clauses: project(),
  hse_client_penalties: project(),
  hse_checklist_changes: project(),
  hse_penalty_rule_changes: project(),
  hse_warning_letters: project(),
  hse_worker_removals: project(),
  hse_arrangements: project(),
  hse_drills: project(),
  hse_observations: project(),
  ctr_labour_commitments: project(),
  ctr_labour_days: project(),
  ctr_compliance: project(),
  ctr_pay_waivers: project(),
  ctr_balance_confirmations: project(),
  ctr_jms_daily_links: project(),
  ctr_pv_indices: project(),
  ctr_pv_periods: project(),
  // The project itself is found by its code.
  proj_projects: project({ column: "code" }),
  // Company-wide operations are filed under a project for approval only.
  wf_instances: project({ where: "doc_type NOT LIKE 'OPS%' AND doc_type<>'WORD_CHANGE'" }),
  ui_work_items: project({ where: "module<>'ops' AND id NOT LIKE 'WORD-%'" }),
  // Files also follow a link from a row in the pack.
  core_files: project({ linked: true }),
  core_record_files: child("core_files", "file_id"),
  core_file_meta: child("core_files", "file_id"),

  core_revision_lines: child("core_revisions", "revision_id"),
  fin_voucher_lines: child("fin_vouchers", "voucher_id"),
  hr_cover_items: child("hr_covers", "cover_id"),
  hr_designation_history: child("hr_people", "employee_id"),
  hr_employee_documents: child("hr_people", "employee_id"),
  hr_employee_profiles: child("hr_people"),
  hr_onboarding: child("hr_people"),
  hr_staff_pay: child("hr_people", "person_id"),
  hr_punch_evidence: child("hr_punches"),
  hr_requisitions: child("hr_work"),
  iam_account_roles: child("iam_project_accounts", "account_id"),
  mdm_item_specs: child("mdm_changes"),
  mdm_tax_terms: child("mdm_changes"),
  mis_adjustments: child("mis_close_items", "item_id"),
  mis_escalations: child("mis_close_items", "item_id"),
  mis_snapshots: child("mis_close_items", "item_id"),
  pay_items: child("pay_periods", "period_id"),
  pay_lines: child("pay_runs", "run_id"),
  pay_run_components: child("pay_documents", "run_id"),
  pay_statement_details: child("pay_lines"),
  plant_cost_splits: child("plant_actions"),
  plant_fuel_receipts: child("plant_entries"),
  plant_fuel_reviews: child("plant_machines", "machine_id"),
  plant_hire_rates: child("plant_actions", "agreement_id"),
  plant_hire_terms: child("plant_actions"),
  plant_library_rates: child("mdm_catalog"),
  plant_machine_units: child("plant_machines"),
  plant_master_details: child("plant_entries"),
  plant_meter_photos: child("plant_entries", "entry_id"),
  plant_pm_plans: child("plant_actions"),
  plant_rent_drafts: child("plant_actions"),
  plant_rent_rules: child("plant_actions"),
  plant_service_parts: child("plant_service_visits", "visit_id"),
  plant_service_bill_lines: child("plant_service_bills", "bill_id"),
  plant_shift_details: child("plant_entries"),
  ui_agentic_history: child("ui_work_items", "item_id"),
  ui_agentic_links: child("ui_work_items", "item_id"),
  ui_agentic_state: child("ui_work_items", "item_id"),
  wf_conditions: child("wf_instances", "instance_id"),
  wf_cycle_snapshots: child("wf_instances", "instance_id"),
  wf_held_drafts: child("wf_instances", "instance_id"),
  wf_history: child("wf_instances", "instance_id"),
  wf_line_decisions: child("wf_instances", "instance_id"),
  wf_queries: child("wf_instances", "instance_id"),
  wf_remark_files: child("wf_instances", "instance_id"),
  wf_seen: child("wf_instances", "instance_id"),
  wf_tasks: child("wf_instances", "instance_id"),

  // `key` is a second column that project rows may hold in place of the id.
  bud_reason_codes: shared({ key: "code" }),
  ra_sor_authorities: shared(),
  ra_sor_import_maps: shared(),
  ra_disciplines: shared({ key: "code" }),
  core_companies: shared({ all: true }),
  core_migrations: shared({ all: true }),
  core_number_counters: shared(),
  core_number_series: shared(),
  core_photo_purposes: shared({ key: "code" }),
  core_revision_reasons: shared({ key: "code" }),
  iam_designations: shared({ key: "code" }),
  iam_roles: shared(),
  // Only what is needed to read a name. The login is replaced by the id.
  iam_users: shared({ columns: ["id", "company_id", "name", "designation"] }),
  mdm_items: shared({ key: "code", own: true }),
  mdm_item_profiles: child("mdm_items"),
  mdm_item_units: child("mdm_items", "item_id"),
  plant_paper_types: shared(),
  wf_definitions: shared(),
  wf_outbox: shared(),

  ...list(
    "secret",
    `core_demo_records core_idempotency_keys core_setup_requests
     iam_backup_codes iam_challenges iam_devices iam_factor_policy iam_limits
     iam_password_history iam_sessions wf_factor_checks wf_requests`,
  ),
  ...list(
    "company",
    `ra_cost_indexes ra_own_rates ra_ohp_profiles ra_ohp_lines bd_options bd_changes hse_statutory_rules
     ra_ohp_options bd_ohp_norms bd_ohp_book_years
     ra_rate_sheets ra_resource_rates ra_lead_lift
     bd_leads bd_opportunities bd_contacts bd_interactions bd_stage_log bd_amendments
     tdr_tenders tdr_team tdr_team_tasks tdr_eligibility tdr_bid_decisions tdr_addenda tdr_queries tdr_date_log tdr_amendments
     tdr_emd tdr_submissions tdr_bid_results tdr_competitors tdr_negotiations tdr_awards tdr_credentials tdr_tender_credentials
     tdr_documents tdr_schedules tdr_boq_items
     core_word_changes core_word_editors core_word_reviews core_word_options
     core_audit core_audit_chain core_audit_checks core_company_holidays core_company_profile core_feature_flags
     core_file_uploads bim_uploads core_holiday_sources core_pincodes core_print_settings qa_formats core_signoff_chains
     core_signoff_versions core_state_holidays core_states core_work_weeks est_settings iam_policy iam_profiles
     fin_accounts fin_bank_accounts fin_category_mappings fin_change_items fin_changes fin_cost_codes
     fin_cost_heads fin_dimension_rules fin_gst_settings fin_posting_rules
     fin_replays
     fin_subledger_checks fin_balance_confirmations
     fin_asset_classes fin_tax_blocks fin_tax_openings fin_asset_costs fin_asset_months
     fin_replays fin_pay_limits fin_cash_cases fin_cheque_books
     fin_protocol_limits fin_sod_acceptances
     bill_invoice_counters
     fin_guarantee_limits
     fin_gst_rules
     mdm_banks mdm_currencies mdm_exchange_rates mdm_payment_terms mdm_tds_forms mdm_tds_sections
     mdm_partner_ids mdm_partner_banks mdm_partner_changes mdm_partner_groups
     inv_ageing_settings mdm_label_settings mis_defaults mis_periods
     ops_backup_checks ops_backup_schedules ops_backups
     ops_project_backup_schedules ops_project_backups ops_restore_requests
     proc_lead_days proc_term_templates proc_vendor_categories
     proc_tc_versions proc_tc_clauses proc_tc_template_clauses
     plant_paper_rules plant_rate_runs plant_rate_settings sig_profiles
     ui_agentic_changes ui_agentic_dismissals ui_agentic_views
     ui_dashboard_downloads ui_favourites ui_home_samples
     ui_navigation_entries ui_options ui_preferences ui_profile_layouts
     wf_activations wf_authority_limits wf_delegations wf_policy_changes
     wf_submit_checklists`,
  ),
  // The groups of the chat and the alerts in them belong to the company.
  ...list(
    "company",
    `msg_conversations msg_members msg_messages ntf_approval_settings ntf_approval_events ntf_approval_routes
     ntf_approval_posts ntf_approval_mutes ntf_approval_follows ntf_push_queue`,
  ),
};
export function scopeOf(table, columns) {
  if (Object.hasOwn(scope, table)) return scope[table];
  return columns.some((c) => c === "project_id" || c === "project_code")
    ? project({
        column: columns.includes("project_id") ? "project_id" : "project_code",
      })
    : null;
}

// The readable copy: what is left out, and what is masked.
const noPeople = (column) =>
  ["HR", "PAY", "WAGE", "IAM", "OPS"]
    .map((x) => column + " NOT LIKE '" + x + "%'")
    .join(" AND ");
const businessPapers =
  "instance_id IN (SELECT id FROM wf_instances WHERE " +
  noPeople("doc_type") +
  ")";
export const readable = {
  // Screens, sign-in accounts and internal records. Not project registers.
  modulesOut: ["iam", "ui", "ops", "mis"],
  tablesOut: `
    fin_posting_log
    pay_lines pay_statement_details pay_documents pay_run_components
    hr_offers hr_wages hr_personnel_entries
    hr_cases hr_requests hr_onboarding hr_staff_documents hr_training_attendance
    hr_candidates hr_covers hr_cover_items hr_employee_documents
    hr_employee_profiles hr_punch_evidence hr_punch_profiles hr_staff_pay
    core_companies core_migrations core_file_uploads core_number_counters
    core_number_issues core_number_series core_posting_queue core_project_series
    core_record_files core_revision_lines
    wf_conditions wf_cycle_snapshots wf_definitions wf_held_drafts wf_outbox
    wf_remark_files wf_seen wf_tasks wf_matrix`
    .trim()
    .split(/\s+/),
  // Rows about one person's pay, health or discipline.
  rows: {
    hr_expiries: "category<>'staff'",
    fin_journals: "module<>'pay'",
    fin_doc_links: "from_type NOT LIKE 'PAY%'",
    fin_journal_lines: "coalesce(event_name,'') NOT LIKE 'pay.%'",
    rmc_cost_lines: "employee_id IS NULL",
    core_revisions: noPeople("entity_type"),
    core_report_signoffs:
      "report_key NOT LIKE 'pay%' AND report_key NOT LIKE 'hr%'",
    ntf_approval_alerts: noPeople("doc_type"),
    wf_instances: noPeople("doc_type"),
    wf_history: businessPapers,
    wf_line_decisions: businessPapers,
    wf_queries: businessPapers,
  },
  // Bookkeeping columns.
  columnsOut: `
    id company_id project_id version updated_at updated_by deleted_at
    request_key creation_input fingerprint hash sha256 device_id
    summary_json filters_json result_json context`
    .trim()
    .split(/\s+/),
  // Only the last four characters are shown, in columns and inside details.
  masked:
    /^(pan|pan_no|aadhaa?r|aadhaa?r_no|uan|uan_no|pf_no|esi_no|gstin|ifsc|ifsc_code|passport|passport_no|licen[cs]e|licen[cs]e_no|account|account_no|account_number|account_tail|bank_account|bank_account_no|bank_ac_no|bank_last4)$/,
  // Money without "paise" in the column name.
  money: { wf_instances: ["amount"] },
  // Pay is given for the whole project only.
  totals: {
    "Pay totals":
      "SELECT r.period AS period,r.kind AS kind,count(*) AS people,sum(l.gross) AS gross_paise,sum(l.deductions) AS deductions_paise,sum(l.employer_pf+l.employer_esi+l.employer_other) AS employer_paise FROM pay_lines l JOIN pay_runs r ON r.id=l.run_id WHERE l.deleted_at IS NULL AND r.deleted_at IS NULL GROUP BY r.period,r.kind ORDER BY r.period,r.kind",
  },
};
