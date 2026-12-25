# CLS Infra full-stack status

**Estimates 103 · Approved** · [Item Master rate analyses, schedules and price impact](../../audit-reports/103-rate-analysis.md)

**Estimates 101–102** · [Estimate records, take-offs, bar bending, review and bids](../../audit-reports/101-102-estimates.md)

**Batching Plant 090** · [Dashboard and monthly close](../../audit-reports/090-rmc-dashboard.md) · [Two-project demo and server register](../../audit-reports/089-rmc-demo.md)

**Machinery through 088** · [Module check](../../audit-reports/088-machinery-check.md) · [Machine Master](../../audit-reports/087-machine-master.md) · [Machine icons](../../audit-reports/086-machine-icons.md) · [Reports](../../audit-reports/085-plant-reports.md) · [Rent drafts](../../audit-reports/084-hire-rent.md) · [Shift sign-off](../../audit-reports/081-shift-log.md) · [Diesel](../../audit-reports/082-diesel.md) · [Rates](../../audit-reports/083-machine-rates.md) · [Fleet](../../audit-reports/078-080-machinery.md) · [Operations](../../audit-reports/074-077-machinery.md) · [Dashboard](../../audit-reports/074-machinery-dashboard.md) · [Demo register and counts](../../audit-reports/073-machinery.md)

**Item Master through 072** · [Whole-module check](../../audit-reports/072-item-master.md) · [Categories and labels](../../audit-reports/069-categories.md) · [Item reports](../../audit-reports/070-item-reports.md) · [GST](../../audit-reports/071-gst.md)

**Payroll through 057** · [Home](../../audit-reports/052-pay-home.md) · [Pages 1–6](../../audit-reports/053-pay-pages.md) · [Pages 7–12](../../audit-reports/054-pay-pages.md) · [Pages 13–15](../../audit-reports/055-pay-pages.md) · [Bank proof and payslips](../../audit-reports/056-bank-payslips.md) · [Pay components master](../../audit-reports/057-pay-components.md)

**051J** · [IT requisitions and backups](../../audit-reports/051J-super-admin.md)

**Catch-up through 051I** · [Approval review](../../audit-reports/051E-approval-review.md) · [Dashboard standard](../../audit-reports/051F-dashboard-standard.md) · [My profile](../../audit-reports/051G-my-profile.md) · [Leave cover](../../audit-reports/051H-leave-cover.md) · [Monthly close](../../audit-reports/051I-monthly-close.md)

**Catch-up through 051D** · [Names map](NAMES_MAP.md) · [My Day](../../audit-reports/051B-my-day.md) · [Work board](../../audit-reports/051C-agentic.md) · [Shared services](../../audit-reports/051D-events.md)

**Step 05 through Prompt 051** · [Payroll example periods and items](../../audit-reports/051-pay-demo.md)

**Step 04 checked through Prompt 050** · [Staff and HR module check](../../audit-reports/050-hr-module.md) · [Proofs, expiry and punch](../../audit-reports/049-hr-proofs-punch.md) · [Designations](../../audit-reports/048-hr-designations.md) · [Clearances, grievances and discipline · 73–78](../../audit-reports/047-hr-clearance-grievance-discipline.md) · [Expenses and exits · 67–72](../../audit-reports/046-hr-expenses-exits.md) · [Feedback, KPIs and expenses · 61–66](../../audit-reports/045-hr-feedback-expenses.md) · [Training setup and performance · 55–60](../../audit-reports/044-hr-performance.md) · [Training and certifications · 49–54](../../audit-reports/043-hr-training.md) · [Self-service and labour cards · 43–48](../../audit-reports/042-hr-self-service.md) · [Workers, contractors and wages, pages 37–42](../../audit-reports/041-hr-labour.md) · [Leave pages 31–36](../../audit-reports/040-hr-leave.md) · [Daily attendance and leave pages 25–30](../../audit-reports/039-hr-requests.md) · [Attendance pages 19–24](../../audit-reports/038-hr-punches.md) · [Onboarding and attendance pages 13–18](../../audit-reports/037-hr-attendance.md) · [Recruitment pages 7–12](../../audit-reports/036-hr-recruitment.md) · [Staff pages 1–6](../../audit-reports/035-hr-staff.md) · [Staff and HR dashboard](../../audit-reports/034-hr-dashboard.md) · [Staff and HR demo records](../../audit-reports/033-hr-demo-rows.md)

**Step 03B through Prompt 032** · [Module verification](../../audit-reports/032-iam-check.md) · [Access administration](../../audit-reports/031-iam-admin.md) · [Account and directory](../../audit-reports/030-iam-pages.md) · [Users and access dashboard](../../audit-reports/029-iam-dashboard.md) · [Users and access demo records](../../audit-reports/028-iam-demo-rows.md)

**Step 03A complete through Prompt 027** · [Company module verification](../../audit-reports/027-company-module.md) · [Company print settings](../../audit-reports/026-print-settings.md) · [Shared report standard](../../audit-reports/025-report-standard.md) · [Company administration](../../audit-reports/024-company-pages.md) · [Company dashboard](../../audit-reports/023-company-dashboard.md) · [Company setup demo records](../../audit-reports/022-demo-rows.md)

**Steps 01 and 02 complete through Prompt 021** · [Frame verification](../../audit-reports/021-step-check.md) · [Login verification](../../audit-reports/013-password-reset.md) · [Workdesk kit](../../audit-reports/014-workdesk-kit.md) · [Desktop](../../audit-reports/015-desktop-navigation.md) · [Phone](../../audit-reports/016-phone-navigation.md)

**Step 00 complete · Prompt 009** · [Foundation check and screenshots](../../audit-reports/009-foundation-check.md)

The seeded app registers **607 method and path pairs** across **209 tables** from **84 migrations**. The foundation check adds a read-only database checker and a repeatable API walk. It adds no deployment routes, tables, flags or permissions. The owner approved the visual review for 051E through 051J and 052 through 057.

Before prompt 002 none of the sixteen server module folders, the database platform, migrations, server entry points or server registry existed. The existing seeds/demo/index.js returned an in-memory Map. The new seed runner reuses it and its three registered task loaders.

| Module | Server folder present | Routes | Tables present | Development flags | Demo rows present |
| --- | --- | ---: | --- | --- | --- |
| ops | yes | 14 | ops_backups, ops_backup_schedules, ops_backup_checks, ops_restore_requests, iam_transfer_events | ff.ops.super ON | roles only |
| core | yes | 53 | mis_periods, mis_close_items, mis_submissions, mis_escalations, mis_snapshots, mis_adjustments, mis_defaults, core_posting_queue, core_idempotency_keys, ntf_approval_alerts,  core_migrations, core_companies, core_feature_flags, core_demo_records, core_audit, core_revisions, core_revision_lines, core_revision_reasons, core_files, core_file_meta, core_capture_records, core_record_files, core_file_uploads, core_photo_purposes, core_audit_chain, core_number_series, core_number_counters, core_number_issues, core_setup_records, core_financial_years, core_project_series, core_holidays, core_gst_items, core_parameters, core_company_profile, core_setup_requests, core_signoff_chains, core_report_signoffs, core_print_settings, core_signoff_versions | ff.core.p0104, ff.core.setup, ff.core.p0103, ff.core.revisions, ff.core.files and ff.core.numbering ON | yes |
| iam | yes | 39 | iam_roles, iam_users, iam_profiles, iam_project_directory, iam_designations, iam_policy, iam_factor_policy, iam_password_history, iam_assignments, iam_sessions, iam_devices, iam_challenges, iam_backup_codes, iam_limits, iam_project_accounts, iam_account_roles, iam_access_requests | ff.iam.p0203 ON | yes |
| ui | yes | 37 | ui_profile_layouts, ui_reporting_lines, ui_profile_records, ui_home_samples, ui_dashboard_downloads, ui_agentic_links, ui_agentic_templates, ui_agentic_dismissals, ui_options, ui_agentic_state, ui_agentic_history, ui_agentic_closes, ui_agentic_views, ui_agentic_changes,  ui_work_items, ui_preferences, ui_context, ui_navigation_entries, ui_favourites | ff.ui.p0313, ff.ui.p0311, ff.ui.p0312, ff.ui.p0307 and ff.ui.home ON | yes |
| eng | yes | 17 | wf_line_decisions, wf_conditions, wf_queries, wf_cycle_snapshots, wf_submit_checklists, wf_seen, wf_remark_files, wf_factor_checks, wf_held_drafts, wf_policy_changes, wf_definitions, wf_instances, wf_tasks, wf_history, wf_matrix, wf_authority_limits, wf_delegations, wf_requests, wf_outbox, wf_activations | ff.workflow.protocol ON | yes |
| msg | yes | 2 | msg_receipts, msg_media | ff.ui.p0307 and ff.core.files ON | no |
| hr | yes | 182 | hr_staff_pay, hr_covers, hr_cover_items, hr_designation_history, hr_employee_documents, hr_site_fences, hr_punch_evidence, hr_people, hr_attendance, hr_work, hr_expiries, hr_employee_profiles, hr_requisitions, hr_candidates, hr_offers, hr_onboarding, hr_attendance_rules, hr_punch_profiles, hr_punches, hr_requests, hr_period_events, hr_leave_rules, hr_leave_closures, hr_leave_carry, hr_wages, hr_staff_documents, hr_training_attendance, hr_personnel_entries, hr_cases | ff.hr.p0702, ff.hr.p0701 ON, hr.designation.required ON for CLS | yes |
| pay | yes | 82 | pay_runs, pay_lines, pay_statement_details, pay_periods, pay_items, pay_documents, pay_components, pay_run_components | ff.pay.p0801, ff.pay.pack59 and ff.mdm.p16608 ON | yes |
| mdm | yes | 33 | mdm_items, mdm_work, mdm_item_profiles, mdm_changes, mdm_catalog, mdm_item_specs, mdm_label_settings, mdm_tax_terms, mdm_states, ra_sor_books, ra_sor_items | ff.mdm.register, ff.mdm.p0603, ff.mdm.p0602 and ff.mdm.p0606 ON | yes |
| plant | yes | 60 | [31 registered tables](../../src/server/modules/plant/index.js), including machinery sources for the MDM library | ff.plant.register, ff.plant.p1701 through p1707, p1709 and p1710 ON | yes |
| rmc | yes | 5 | rmc_pours, rmc_batches, rmc_tickets | ff.rmc.register, ff.rmc.p2002 ON | yes |
| est | yes | 27 | est_rate_sources, est_documents, est_sections, est_items, est_resources, est_rate_reviews, est_cost_allocations, est_versions, est_sheets, est_sheet_history, est_reviews | ff.est.register, ff.est.p0901, ff.est.p0902, ff.est.p0903 ON | yes |
| proj | yes | 1 | proj_projects, proj_wbs, proj_sites, proj_stores | ff.ui.p0307 ON | yes |
| ctr | no | 0 | — | — | no |
| bud | no | 0 | — | — | no |
| plan | no | 0 | — | — | no |
| proc | yes | 2 | [17 tables](../../migrations/20261224340000_proc_core.up.sql) | ff.proc.p1501 to ff.proc.p1505 ON | yes |
| inv | yes | 25 | [24 tables](../../migrations/20261225049000_inv_core.up.sql) and `inv_issues` | ff.inv.p1601 to ff.inv.p1605 ON | yes |
| fin | yes | 24 | [10 registered tables](../../src/server/modules/fin/index.js), and 6 common masters under mdm | ff.mdm.p0605, ff.fin.p2302, ff.fin.p2304 and ff.fin.p2307 ON | yes |

Routes count registered handlers for a seeded development instance. Demo rows mean stored SQLite records after the seed runs. In-memory UI samples alone are excluded. The two projects use the proj tables. The six setup records use core_setup_records, the six access records use iam_access_requests and the six HR dashboard records and one routine hiring request use hr_work with the roster in hr_people and daily marks in hr_attendance. Upgraded databases may retain unused setup, IAM, HR and project snapshots. Prompt 002 user snapshots may remain on upgraded databases. Authentication reads only iam_users. There are 29 demo users with 41 assignments. See [flag values](FLAGS.md) and [database changes](DB_CHANGES.md).

See [Scan and Photo](../../audit-reports/017-scan-photo.md) and [Home and Needs you today](../../audit-reports/018-home-needs-you.md) for verification and screenshots.

The [personal dashboard](../../audit-reports/008-module-home-and-needs-you.md) uses GET /api/v1/ui/home for My Work. Home combines GET /api/v1/ui/home/needs-you with GET /api/v1/ui/launchpad for the person's open work, totals and permitted modules. All three accept projectId=all or a permitted project code. Further modules register their dashboards separately.

The [numbering service](../../audit-reports/007-number-series-and-codes.md) adds one read-only preview route. Owning modules issue numbers in the transaction that saves the record. The My work screen shows the available item or machine previews for authorized users.

The files service adds thirteen core handlers and five UI handlers for documents, history and QR resolution. See [files and photos](../../audit-reports/006-files-photos-audit.md) for storage, permissions and offline delivery.

The core count includes four revision reads and two demo-only owner writes. See [the revision report](../../audit-reports/005-revision-mode.md) for the integration contract and examples.

## Foundation API inventory

All paths below are relative to `/api/v1`. The counts above include the health endpoint under core and the five file-related UI handlers under ui. The two demo revision writes are mounted only in opt-in development and test environments.

| Area | Method | Paths |
| --- | --- | --- |
| Health | GET | `/health` |
| Project details | GET | `/proj/projects?projectId=…` |
| Project Chat | GET, POST | `/msg/media?projectId=…` |
| Identity | GET | `/iam/me`, `/auth/me` |
| Account details and roles | GET | `/iam/account?view=…`, `/iam/roles` |
| Access administration | GET | `/iam/assignments`, `/iam/effective-access`, `/iam/policy`, `/iam/organisation`, `/iam/projects`, `/iam/org-chart`, `/iam/cost-centres`, `/iam/login-history` |
| Profile preferences | POST | `/iam/profile` |
| Users and access | GET | `/iam/home?projectId=…` (optional `view=users`), `/iam/access?projectId=…` |
| Password recovery | POST | `/auth/forgot`, `/auth/reset`, `/auth/password` |
| Second steps | POST | `/auth/otp/send`, `/auth/otp/verify`, `/auth/pin/set`, `/auth/pin/verify`, `/auth/totp/setup`, `/auth/totp/confirm`, `/auth/backup-codes` |
| Authentication | POST | `/auth/login`, `/auth/logout`, `/iam/auth/login`, `/iam/auth/logout`, `/iam/auth/otp/send`, `/iam/auth/otp/verify`, `/iam/auth/pin/verify`, `/iam/auth/forgot`, `/iam/auth/reset` |
| Account security | POST | `/iam/auth/pin/set`, `/iam/auth/totp/setup`, `/iam/auth/totp/confirm`, `/iam/auth/backup-codes`, `/iam/auth/password` |
| Workflow | GET | `/workflow/protocol`, `/workflow/protocol/mine`, `/workflow/protocol/signoff`, `/workflow/tasks`, `/workflow/instances/:id`, `/workflow/definitions` |
| Workflow | POST | `/workflow/tasks/:id/act`, `/workflow/instances/:id/resubmit`, `/workflow/instances/:id/withdraw`, `/workflow/definitions/:id/activate` |
| Revisions | GET | `/core/revisions`, `/core/revisions/compare`, `/core/revisions/:id`, `/core/revision-reasons` |
| Demo revisions | POST | `/core/demo-revisions/:projectId`, `/core/demo-revisions/:projectId/:id/:action` |
| Evidence and audit | GET | `/core/files`, `/core/files/:id`, `/core/files/:id/download`, `/core/photos`, `/core/photo-purposes`, `/core/record-files`, `/core/audit/record` |
| Evidence | POST | `/core/files`, `/core/files/uploads`, `/core/files/uploads/:id/complete`, `/core/record-files` |
| Upload chunks | PUT | `/core/files/uploads/:id` |
| Evidence links | DELETE | `/core/record-files/:linkId` |
| Company print settings | GET, PUT | `/core/print-settings` |
| Submit a chain for approval | PUT | `/core/signoff-chains/:reportKey` |
| Print identity and chains | GET | `/core/letterhead`, `/core/signoff-chains` |
| Report history | GET, POST | `/core/report-signoffs` |
| Admin download log | GET | `/core/report-downloads` |
| Company settings | GET, PATCH | `/core/company-settings` |
| Financial years | GET, POST, PATCH | `/core/financial-years` |
| Numbering | GET, POST, PATCH | `/core/numbering` and POST `/core/numbering/submit` |
| Parameters | GET, POST, PATCH | `/core/parameters` |
| Holidays | GET, POST, PATCH | `/core/holidays` |
| Company dashboard | GET | `/core/home?projectId=all`, `LVR-A` or `NH44-B` |
| Company setup | GET | `/core/setup?projectId=LVR-A` or `/core/setup?projectId=NH44-B` |
| Numbering | GET | `/core/numbering/preview` |
| Home and objects | GET | `/ui/home`, `/ui/home/needs-you`, `/ui/launchpad`, `/ui/objects/:type/:id/documents`, `/ui/objects/:type/:id/timeline`, `/ui/qr/resolve` |
| Navigation | GET | `/ui/navigation`, `/ui/navigation/registry`, `/ui/context-options`, `/ui/bell`, `/ui/search`, `/ui/search/commands` |
| Phone | GET | `/ui/device-settings`, `/ui/favourites` |
| Phone | POST, PUT, DELETE | `/ui/favourites` |
| Saved project | PUT | `/ui/context` |
| Personal display settings | GET, PATCH | `/ui/preferences` |
| Object documents | POST | `/ui/objects/:type/:id/documents` |
| Object documents | DELETE | `/ui/objects/:type/:id/documents/:linkId` |

## Startup

Use Node 24 or later. Install dependencies with `npm ci`. Copy `.env.example` to `.env` for local settings. Set ERP_DEMO_SEED=true only for an isolated local demo with a sample password in DEMO_PASSWORD. The default switch is false. Keep .env and the database private.

- `npm run dev` starts Express on port 3000 and Vite on 5173 by default. Vite proxies /api to Express. Development and test apply migrations before listening. The opted-in demo seed runs after migrations.
- `npm start` starts the API only. Staging and production require an explicit `npm run migrate` before startup and reject demo seeding.
- `npm run migrate` applies pending migrations. `npm run migrate:down` reverts one migration. Use a scratch database for rollback checks.
- `npm run seed:demo` seeds CLS Infra, ten audited company flags, both projects, demo logins, then the core, IAM and HR work items, three series approval histories, two project approval examples, two project estimate histories, 16 HR feedback, KPI and expense records, ten policy, exit, grievance and disciplinary records, 42 company number series with 42 project assignments, five project parameters, fourteen capture records and four personal tasks and alerts. The same seed on unchanged data writes zero rows.
- GET /api/v1/health returns the database state and migration count. See [IAM operations](IAM.md) for sessions, user IDs and recovery. Staging and production require a 32-byte hexadecimal AUTH_KEY and keep IAM disabled under the foundation flag rules.
- Use `npm run erp:permission-audit` and `npm run erp:db-lint` to check registered routes, roles, keys and indexes.

## Machinery 081–083

Shift evidence and independent sign-off, diesel reports, daily tank readings, PMV slip matching and approved-source equipment rates use the real project services. Stores will supply certified issue lines in Step 16. The service leaves the store quantity and variance empty until then. Monthly rate publication runs on the second day in India, once per enabled company, for the previous calendar month. The demo has approved fleet costs for September to November 2026 and active December hire agreements.

## Machinery 084–085

Rent drafts price certified time against dated hire agreements. The maker can refresh a returned draft after late certification. Only final approval releases a posting. The December demo shows two certified PR-2 days and one pending shift. The older 26-day planning record is separate from paid attendance. Machinery reports cover 17 registers with server-calculated totals and the shared sign-off and download ledger.

## Checks

Run `npm run erp:db-check` after migration. It opens the configured SQLite database read-only, checks integrity and foreign keys, compares the migration checksums and schema against a fresh in-memory database, and verifies each company audit chain.

Run `node scripts/fullstack_smoke.mjs` to exercise approval, return, resubmission, revision comparison, photo evidence, audit, item numbering and personal work. It starts a temporary loopback test app with an in-memory database, generated password and isolated uploads. A test-only estimate handler calls the existing revision services to submit a baseline and open its successor. The remaining steps use the registered application routes.

Run `npm run erp:migration-check`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run erp:route-check`. The unit tests run before the Playwright suite. The browser checks use system Chromium or the browser installed by Playwright.
