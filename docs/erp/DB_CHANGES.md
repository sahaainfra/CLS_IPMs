# Database changes

| Migration | Objects and purpose | Rollback |
| --- | --- | --- |
| 20261218144624_core_foundation | core_companies, core_feature_flags, core_demo_records and core_audit, with indexes on company foreign keys. The runner maintains core_migrations separately. | Removes these four foundation tables in dependency order. Use only on disposable databases or after backup. |
| 20261218144625_core_flags_fullstack_steps_1_14 | Twelve rows across four implemented gates. One default OFF and two environment overrides ON per flag. | Deletes only rows marked with this migration's origin. Existing rows and company settings survive. |
| 20261218150000_iam_identity | iam_roles, iam_policy, iam_users, iam_assignments, iam_sessions, iam_devices, iam_challenges, iam_backup_codes and iam_limits. Includes 30 role templates. | Removes these nine tables in dependency order. Back up identities and secrets first. |
| 20261218150001_iam_assignment_index | Index on iam_assignments.role_code for the role foreign key. | Removes that index only. |
| 20261218160000_wf_maker_role | Workflow definitions, instances, tasks, history, matrix, authority limits, delegations, requests and outbox. Seeds six chains and the protocol gate. | Removes the nine workflow tables and the migration’s flag rows. Back up approval history first. |
| 20261218160001_wf_company_activation | Adds wf_activations for per-company definition selection. Existing instances retain their definition IDs. | Removes the company overrides and restores seeded defaults. |
| 20261218170000_core_revisions | Adds core_revisions, core_revision_lines, core_revision_reasons, scoped unique indexes and the revision flag. | Removes the three tables and migration-owned flag defaults. Back up the register first. |
| 20261218180000_core_file_meta | File metadata, purposes, upload sessions, record links, file catalogue and a hash chain over core_audit. | Removes these six tables, new audit index and migration flag rows. Keep original files and back up the catalogue before rollback. |
| 20261218190000_core_numbering | Company number series, scoped counters, unique issue ledger and ff.core.numbering defaults. | Removes the three new tables and migration-owned defaults. Back up issue history first. |
| 20261218200000_ui_home | ui_work_items for assigned tasks and alerts, person and project indexes, workflow and photo lookup indexes, ff.ui.home defaults. | Removes the new table, indexes and migration-owned defaults. Back up personal work first. |
| 20261218210000_iam_factors | iam_factor_policy can require a second factor across a company. | Removes that policy. Mandatory roles remain protected. |
| 20261218220000_iam_history | iam_password_history stores the previous two salted hashes for each user. | Removes history only. Current hashes remain. |
| 20261218230000_ui_preferences | ui_preferences stores per-person display and menu choices within a company. | Removes stored choices only. |
| 20261219000000_ui_navigation | Ordered ui_navigation_entries, per-user ui_context and scoped msg_receipts. | Removes the navigation registry, saved project choices and unread receipts. |
| 20261219010000_ui_favourites | ui_favourites stores the ordered page paths for each person and company. | Removes saved favourite lists only. |
| 20261219020000_core_capture_records | Scoped photo destinations with project, purpose and record name. | Removes the new table and index. Back up record references before rollback. |
| 20261219020100_core_capture_purpose | Adds a lookup index for the purpose foreign key. | Removes this index. |
| 20261219030000_msg_media | Project chat references to existing files or record codes, unique per sender and retry key. | Removes chat references and their indexes. |
| 20261219040000_proj_projects | Adds projects, top WBS levels, sites and stores with company and project constraints. | Removes stores, sites, WBS and projects in dependency order. |
| 20261219050000_core_setup | Adds project financial years, setup records, series assignments, holidays, GST items, a series approval chain and setup flag. | Removes setup tables, migration defaults and the unused approval definition. |
| 20261219060000_core_parameters | Stores project parameter codes, values and lifecycle state for setup reporting. | Removes the project parameter table. |
| 20261219070000_core_admin | Company profile fields, setup retry keys and independent IT review for system administrator series. | Removes the two new tables and unused review definition. |
| 20261219080000_core_reports | Seven default role chains and an audited sign-off and download ledger. | Back up sign-offs before removing both new tables. |
| 20261219090000_core_print_settings | Effective company print settings, sign-off versions and two-step CORE_SIGNOFF review. | Back up settings and proposals before removing both tables. Retains referenced workflow definition. |
| 20261219100000_iam_access | Adds iam_project_accounts, iam_access_requests, scoped keys and the IAM_ACCESS manager and administrator workflow. | Back up access data first. Down removes both new tables and the unreferenced workflow definition. |
| 20261219110000_iam_account_roles | Adds one reporting group per project account without changing authorization roles. | Back up the group assignments before removing this table. |
| 20261219120000_iam_profiles | Account display names and contact preferences isolated from verified login channels. | Export preferences before dropping this table. |
| 20261219130000_iam_directory | Project reporting leads, centre descriptions and company designation grades. | Export directory and designations before removing both tables. |
| 20261219140000_hr_workforce | Project staff and workers, daily attendance, numbered HR work and Manager → HR approval definition. | Export HR data before rollback. Retain the definition while referenced. |
| 20261219150000_hr_expiries | Project staff documents, contractor licences and certificates with expiration dates. | Export expiry records before removing the table. |
| 20261219160000_hr_staff | Employee joining dates and proof states, hiring positions and priority, scoped creation retries. | Export profile and requisition details before removing both extensions. |

The migration ledger stores IDs, SHA-256 checksums and UTC application times. The runner uses a single SQLite transaction per invocation. An edited or reordered migration halts the run. Demo payloads are snapshots for the initial workspace. They are separate from the operational tables that later prompts will add.
| 20261219170000_hr_recruitment | Project candidates with experience in thousandths and linked offers with annual pay in paise. | Export offers and candidates before removing these tables. |
| 20261219170100_hr_recruitment_indexes | Project-first indexes on candidates and offers. | Remove both indexes. |
| 20261219180000_hr_attendance_rules | Employee site induction and safety kit checks, shifts, attendance policies and dated assignments with project references. | Export attendance settings and checklist entries before rollback. |
| 20261219190000_hr_punches | Project user to staff links and attendance events with crew counts in thousandths. | Export links and punches first. Existing daily attendance marks are retained. |
| 20261219200000_hr_requests | Attendance corrections, overtime in thousandths of an hour, leave applications and project month lock history. | Export requests and period decisions before rollback. Linked workflow history and attendance marks remain. |
| 20261219210000_hr_leave | Project leave rules, year-end submissions and employee carry-forward snapshots in thousandths of a day. | Export snapshots, closures and rules before rollback. Existing leave work and protocol history remain. |
| 20261219220000_hr_wages | Trade and skill rates with daily minimums in paise and effective dates. | Export rates before rollback. Protocol history survives. |
| 20261219230000_hr_development | Employee requests, training setup and sessions, goals and appraisals, plus training attendance and skill evidence. | Export attendance and documents before rollback. Existing proofs, certificates and protocol history survive. |
| 20261220000000_hr_feedback_expenses | Add hr_personnel_entries for project feedback, KPI cycles and personal requests, using the shared standard approval chain. | Export entries before rollback. Down removes the new table and leaves workflow history intact. |
| 20261220010000_hr_cases | Add hr_cases for policies, exits with handover, grievances and disciplinary notices. Apply scoped permissions to 11 existing navigation paths. | Export cases first. Down removes the case table and restores the prior navigation permissions. Workflow and audit history remain. |
| 20261220020000_hr_designations | Add nullable iam_profiles.designation_id and effective-dated hr_designation_history. Demo provisioning initializes current assignments. | Export profile titles and history before down removes the column and history. Existing staff assignments remain. |
| 20261220030000_hr_documents_punch | Link proofs to hr_employee_documents with decisions and valid_to. Add hr_site_fences, hr_punch_evidence and ATTENDANCE. | Export review and location records before rollback. Core files and punches remain. Retain the purpose when in use. |
| 20261220040000_pay_register | Add pay_periods for monthly project totals and pay_items for six numbered work records, with ff.pay.p0801 defaults. | Export both tables before down. It removes item and period storage and the migration-owned defaults. Shared numbering, workflow, audit and company settings remain. |
| 20261220050000_ui_my_day | Add ff.ui.p0311 My Day navigation. | Export records before rolling back this addition. |
| 20261220050100_ui_agentic | Add ff.ui.p0312 ui_agentic_links, ui_agentic_templates, ui_agentic_dismissals, ui_options, ui_agentic_state, ui_agentic_history, ui_agentic_closes, ui_agentic_views, ui_agentic_changes. | Export records before rolling back this addition. |
| 20261220050200_shared_events | Add  core_posting_queue, core_idempotency_keys, ntf_approval_alerts. | Export records before rolling back this addition. |
| 20261220050300_workflow_review | Add wf_line_decisions, wf_conditions, wf_queries, wf_cycle_snapshots, wf_submit_checklists, wf_seen, wf_remark_files, wf_factor_checks, wf_held_drafts, wf_policy_changes and two authority thresholds on wf_authority_limits. | Export new records before reversing the migration. |
| 20261220050400_dashboard_standard | Add ui_home_samples, ui_dashboard_downloads. | Export new records before reversing the migration. |
| 20261220050500_my_profile | Add ui_profile_layouts, ui_reporting_lines, ui_profile_records. | Export new records before reversing the migration. |
| 20261220050600_leave_cover | Add hr_covers, hr_cover_items and instance_id and cover_id on wf_delegations. | Export new records before reversing the migration. |
| 20261220050700_monthly_close | Add mis_periods, mis_close_items, mis_submissions, mis_escalations, mis_snapshots, mis_adjustments, mis_defaults. | Export new records before reversing the migration. |
| 20261220050800_ops_super_admin | Adds IT request details, staff and assignment links, transfer events, four backup tables, role definitions, workflows and navigation. | Export operational records, retire assignments to new roles, then reverse the new columns, tables and definitions. Encrypted files remain external. |
| 20261220051000_pay_home | Adds wage, staff and employee contribution amounts in paise to pay_periods and moves the menu to /pay/home. | Reverts navigation, then removes the three cost columns. |
| 20261220051100_pay_pages_53 | Adds pay_documents, scope and source indexes, PAY_REVIEW and six menu entries. | Export documents and retire active reviews before reversing. |
| 20261220051200_pay_pages_54 | Adds six Payroll menu entries for worker pay, compliance and payment records. | Removes only the new menu entries. |
| 20261220051300_pay_pages_55 | Adds final settlement, My Payslips and declaration navigation. | Removes only these menu rows. |
| 20261220051400_pay_bank | Adds the Telugu payslip flag and optional final four digits on HR bank evidence. | Archive suffixes first, then reverse the new column and flag defaults. |
| 20261220051500_pay_components | Adds immutable pay_components definitions, pay_run_components links, master navigation and flag. | Archive the two new tables and related approval history before rollback. |
| 20261220051600_pay_reports | Approved run lines and report navigation using the existing HR history. | Export records before rollback. |
| 20261220051700_pay_statements | Statutory, attendance and masked payment workings and report routes. | Export records before rollback. |
| 20261220051800_mdm_register | Item Master items and review records. | Export records before rollback. |
| 20261220051900_mdm_pages | Item categories and units, dated common masters, proposed revisions, Item Master flag and navigation. Keep pay components restricted to payroll viewers. | Export changes and profiles before rollback. |
| 20261221020000_mdm_catalog | Adds mdm_catalog, mdm_item_specs, a scoped name index, steward workflow and routes for Item Master and partners. New item uses mdm.record.view. | Export catalogues and requests first. Roll back only before issuing live requests, as workflow history references the definition. |
| 20261221030000_mdm_tax_reports | Category history index, label sizes, GST terms and view, supply states and navigation. | Archive states, terms and label settings before reversal. |
| 20261221040000_plant_register | Machinery fleet, typed operational records, scoped indexes and register flag. | Roll back unused installations only. Preserve issued numbers and workflow history. |
| 20261221050000_plant_home | Weekly machine use, other expiry and fuel checks, monthly diesel and hire reconciliation, Machinery navigation and dashboard flag. | Before reversal archive weekly totals, checks and reconciliations. Restores the original /plant navigation entry. |
| 20261221060000_plant_operations | Adds plant_entries, scoped foreign keys and indexes, 17 navigation rows and three Machinery gates for equipment, logs and fuel. | Archive entries, number issues and review history before reversal. Remove the migration navigation and flag defaults and the entries table on unused installations only. |
| 20261221070000_plant_fleet | Adds plant_profiles, plant_actions, plant_paper_types and plant_documents with scoped machine references, due and period indexes, eleven navigation entries, Maintenance menu access and three gates. | Archive actions, documents, file links, approvals and postings before reversal. Reversal removes the added schema and navigation, preserving shared files and workflow history. |
