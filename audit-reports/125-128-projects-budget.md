# Projects and Budget · 125–128

## Database and server

Migration `20261222162500_project_reports_budget` adds five tables and project indexes. The down script removes the new default navigation, print settings and flags while retaining transactions and approval records. Versions of the approval definitions remain available for historical records.

| Table | Change |
|---|---|
| `proj_milestone_payments` | Stores a payment amount or percentage separately from cumulative milestone progress. |
| `bud_documents` | Tracks originals, revisions, transfers, contingency drawdowns, budget policy, department plans and allocation rules. |
| `bud_lines` | Preserves generated and adjusted cost, reason, WBS, resource, quantity, unit, default cost code, rate and sale value. |
| `bud_phases` | Stores monthly cost and sale forecasts that reconcile to the budget. |
| `bud_cost_entries` | Supplies the committed and actual cost inputs. The demo leaves these empty pending purchasing and ledger events. |
| `wf_definitions` | Adds Finance review to Budget approval paths and retains the Director threshold. |
| `core_signoff_chains` | Adds provisional project and project money chains until Step 24. The existing PCE role represents the engineering preparer. |
| `ui_navigation_entries` | Adds Project reports and Budget routes and hides the duplicate legacy Budget entry. |
| `core_feature_flags` | Enables ff.bud.p1201 in development, test and demo. Reports use ff.proj.p1001. |

All paths below are relative to `/api/v1`. The catalogue lists 27 reports across seven groups. Prompt 125 calls for 26 but names 27. All named reports are included.

| Method and path | Purpose |
|---|---|
| GET /proj/reports | Returns visible reports, formats, versions, project filters and four summary measures. |
| GET /proj/reports/:key | Returns the scoped rows, columns, totals, approval state and a digest for the selected dates and BOQ. |
| GET /proj/baseline-packs/:id/print | Returns authorised commercial baseline print data. |
| GET /proj/projects/:id/milestones | Includes payment detail when it is recorded. |
| POST /proj/milestones | Validates the payment basis with the milestone. |
| POST /core/report-signoffs | Rechecks the source data, role, scope, row count and file metadata before recording a download. |
| GET /bud/home | Returns authorised projects, work and workflow state, counts, chart data, snapshot and close status. |
| GET /bud/budgets | Lists scoped originals and revisions with margins. |
| GET /bud/budgets/:id | Returns the record, history, projected monthly amounts and line detail. |
| GET /bud/budgets/:id/margin | Returns pre-reserve and post-reserve margins, target, contingency and WBS warnings. |
| GET /bud/changes | Lists scoped transfers and drawdowns. |
| GET /bud/cost-alerts | Reports WBS spending above the approved line. |
| GET /bud/check-config | Reads budget check settings. |
| GET /bud/departments | Reads the department plans. |
| GET /bud/allocations | Reads allocation rules. |
| POST /bud/generate | Creates an original from an approved pack and mapped contract BOQ. |
| POST /bud/budgets/:id/adjust | Records revised line costs and reasons. |
| POST /bud/budgets/:id/phasing/generate | Generates the monthly S-curve. |
| POST /bud/budgets/:id/amend | Starts a controlled revision from the current approved version. |
| POST /bud/changes | Validates the source, destination and available funds for a change. |
| POST /bud/documents/:id/submit | Sends or resends the maker’s document through the approval protocol. |
| POST /bud/check-config | Creates a check policy for approval. |
| POST /bud/departments | Creates an annual department budget. |
| POST /bud/allocations | Creates an overhead allocation rule. |
| GET /ui/launchpad | Includes scoped Budget work counts. |
| GET /ui/home/needs-you | Uses the existing workflow inbox to surface Budget decisions. |

### Project server verification

Migration suffixes refer to 22 December 2026. Test names omit the `tests/proj-` prefix and `.test.js` suffix. The walk uses the live HTTP interface on a separate demo database.

| Server change | Migration | Route or data source | Evidence | Result |
|---|---|---|---|---|
| Contract terms | 100500 contracts | /proj/projects/:id/terms | setup-wizard, payment-terms | Pass |
| Contract milestone links and payment basis | 113800 milestones, 162500 reports | /proj/projects/:id/milestones | milestones, reports | Pass |
| Withheld and released amounts | 113800 milestones | /proj/reports/withheld-and-released | milestones, reports | Pass |
| Milestone and pack documents | Shared file protocol, 113800 milestones | /core/record-files | walk, milestones | Pass |
| Monthly receipts and payments in project scope | 153300 commercial | /fin/receipts, /fin/payments, /proj/money | money, reports | Pass |
| Estimate to BOQ without a tender | 153300 commercial | /proj/versions/import-from-estimate | boq-from-estimate, walk | Pass |
| BOQ WBS code | 153300 commercial, 155400 allocations | /proj/boq-mapping | boq-from-estimate, reports | Pass |
| Bulk BOQ import and WBS generation | 153300 commercial | /proj/projects/:id/wbs/from-boq | boq-from-estimate, walk | Pass |
| Bank guarantee register | 100500 contracts, 153300 commercial | /ctr/bank-guarantees | money, reports | Pass |
| Part-wise defects liability | 100500 contracts | /proj/projects/:id/dlp | payment-terms, reports | Pass |
| Extensions | 100500 contracts | /proj/projects/:id/history | contract-summary, walk | Pass |
| Security and deductions per bill | 153300 commercial | /bill/control-tower | money | Pass |
| Payment tree and STAGE billing | 100500 contracts, 153300 commercial | /proj/projects/:id/payment-stages | billing-basis, walk | Pass |

### Budget results

| Project | Sale including GST | Approved cost | Margin before reserve | Waiting |
|---|---:|---:|---:|---:|
| Lakeview | ₹174.64 Cr | ₹131.40 Cr | ₹18.04 Cr · 12.19% | 1 |
| NH-44 | ₹101.48 Cr | ₹76.90 Cr | ₹9.91 Cr · 11.52% | 1 |
| Combined | ₹276.12 Cr | ₹208.30 Cr | ₹27.95 Cr · 11.94% | 2 |

The dashboard uses the approved BUD-0007 and BUD-0009. BUD-0011 awaits Mahesh R at ₹132,59,98,000.00 and 11.38% margin. BCR-0004 transferred ₹35,00,000.00 from contingency to the piles, leaving ₹1,04,00,000.00. BCR-0006 awaits Sravani T for a ₹60,00,000.00 transfer. The ₹9.60 Cr office budget and revenue allocation rule are approved. No ledger postings were generated.

The Budget tests check cost splits, scoped access, the waiting list, permissions, revised amounts after a return, required rephasing, and blocking finalisation with one escalation when inputs are missing. The report tests cover all keys, client-contract guarantees, advances, stage totals, BOQ totals, extensions, conditions for names on signatures, invalid requests and stale downloads.

## Walk without a tender

The demo already contains NH44-B. The walk creates NH44-C to keep the existing bridge and its history intact. It also checks NH44-B.03.002 on the original bridge. The installed activation chain requires Finance between PM and PD. The walk follows that chain.

1. EPC wizard without tender, six milestones, guarantee warning — pass
2. project activation with PM, Finance, PD and Director — pass
3. assign estimation and commercial roles via IT — pass
4. approved estimate imported as contract BOQ — pass
5. WBS hierarchy, zero unmapped lines and frozen contract BOQ — pass
6. commercial baseline and bridge schedule with balanced stage totals — pass
7. baseline evidence attached through the file protocol — pass
8. P1 piles photo and ₹1,54,80,000.00 achieved — pass
9. M-04 photo, 20 days late and 1% withholding of ₹86,00,000.00 — pass
10. fortnight list with one commitment kept — pass
11. EOT adds 91 days only after approval — pass
12. answered point and securities — pass
13. report data and signed download log guarantees-and-expiry — pass
14. report data and signed download log dlp-register — pass
15. report data and signed download log project-data-sheet — pass
16. report data and signed download log boq-with-wbs-codes — pass
17. new budget generated from approved contract BOQ and phased — pass

The ₹86 Cr EPC contract starts under the tenth-day rule after the 5 June 2025 LOA. Its performance guarantee expires 30 September 2027, before the original completion date. The tests check a 10% advance, 5% retention, 2.5% security, 3% guarantee, excluded secured advance, and separate bridge and lighting liability periods. The approval walk grants 91 days on the new project. The separate Lakeview request for 92 days remains pending, leaving 286 days to its approved completion on the 18 December demo clock.

## Screens and consistency

The workdesk covers the dashboard, 31 project pages, setup wizard, money views and reports. Lists use the workdesk and record detail, setup uses the stepped form, the contract and billing editors use the project detail pattern, and reports use the shared print controls and phone preview. Budget uses the shared WorkList, StepBar and Overview with a module-specific panel for its four filters and decisions. No separate shell was introduced. The original design ZIP was unavailable, so the screenshots document the live layouts without a pixel comparison against the references.

The wizard, summary, terms, money and report services reuse the contract terms helpers. Excluded clauses show “Not in contract”. LVR-A.03.004 identifies the same RCC slab and beam line in the estimate, project BOQ, WBS, mapping, Excel and PDF. The download checks read both formats, inspect signatures on the last PDF page, check the setup stamp, and verify a ZIP entry. The sign-off chains remain provisional until Step 24.

## File changes

| File | Purpose |
|---|---|
| `docs/erp/DB_CHANGES.md` | Records the new schema and rollback behavior. |
| `docs/erp/FLAGS.md` | Documents the Budget gate. |
| `docs/erp/NAMES_MAP.md` | Maps new screens and services to the existing project and workflow names. |
| `docs/erp/PERMISSION_BASELINE.json` | Records the Budget and report permission mappings. |
| `e2e/admin-checks.js` | Checks all 13 print chains in shared admin layout tests. |
| `e2e/bud-home.spec.js` | Checks tiles, project switches, filtering, approval detail, permissions and four screen widths. |
| `e2e/core-pages.spec.js` | Checks the two additional report chains on company settings. |
| `e2e/foundation-home.spec.js` | Checks the new Budget item in the director’s scoped inbox alongside site work. |
| `e2e/home.spec.js` | Verifies that the project switch keeps BUD-0011 in the Lakeview list. |
| `e2e/hr-pages.spec.js` | Separates live HR fixture setup from the browser timeout. |
| `e2e/personal-fixture.js` | Separates demo build and seed time from the browser timeout. |
| `e2e/proj-commercial.js` | Archives commercial review screenshots with the whole-module check. |
| `e2e/proj-contract.spec.js` | Exercises EOT history alongside the new pending extension. |
| `e2e/proj-milestones.spec.js` | Archives milestone evidence with the whole-module check. |
| `e2e/proj-reports.spec.js` | Checks downloads, stamp, signatures, report permissions and phone layout. |
| `e2e/proj-review.js` | Checks normal and XL layouts and captures the review states at all four widths. |
| `migrations/20261222162500_project_reports_budget.down.sql` | Removes the added navigation and defaults while retaining approval history and data. |
| `migrations/20261222162500_project_reports_budget.up.sql` | Adds the budget tables, milestone payment basis, indexes, menu, flag, workflows and print chains. |
| `scripts/fullstack_smoke.mjs` | Runs the new project walk and checks the expanded company print settings. |
| `scripts/permission-audit.mjs` | Audits the Budget route permissions and updated print chain count. |
| `scripts/project-walk.mjs` | Exercises a new EPC project without a tender over HTTP and verifies its first budget. |
| `seeds/demo/bud.js` | Generates and adjusts the two baselines, phases costs, sets policies and runs real approvals. |
| `seeds/demo/proj-billing.js` | Seeds Lakeview’s pending extension for the timeline and reports. |
| `seeds/demo/two-projects.js` | Runs the Budget seed after project billing. |
| `src/client/modules/bud/Budget.jsx` | Provides the budget register, full values, version comparison, generation and change forms. |
| `src/client/modules/bud/budget.css` | Styles resource charts, cards, action areas and compact layouts with shared tokens. |
| `src/client/modules/bud/common.jsx` | Shares the project switch, approval chain, translations and data states. |
| `src/client/modules/bud/home/BudHomePage.jsx` | Loads the Budget workdesk with the module configuration. |
| `src/client/modules/bud/home/Charts.jsx` | Renders server-calculated resource costs and quarterly flows. |
| `src/client/modules/bud/home/ModuleHome.jsx` | Displays the work list, decision controls, tiles and shared overview. |
| `src/client/modules/bud/home/homeConfig.js` | Defines tile order, labels, value formatting and row presentation. |
| `src/client/modules/bud/index.js` | Registers lazy Budget routes. |
| `src/client/modules/proj/Inputs.jsx` | Reuses the common rupee formatter for contract fields. |
| `src/client/modules/proj/Milestones.jsx` | Captures a payment amount or percentage on a payment-linked milestone. |
| `src/client/modules/proj/Reports.jsx` | Adds period, BOQ and project selection, preview, Excel, PDF and ZIP actions. |
| `src/client/modules/proj/Summary.jsx` | Opens the report page with the selected project. |
| `src/client/modules/proj/Wizard.jsx` | Passes React field keys directly to preserve stable controls. |
| `src/client/modules/proj/index.js` | Adds the report route to Projects. |
| `src/client/modules/proj/labels.js` | Adds report translations. |
| `src/client/modules/proj/reports.css` | Sizes report cards, filters, controls and the preview. |
| `src/client/platform/print/printStandard.js` | Registers both provisional sign-off chains. |
| `src/client/platform/print/toXlsx.js` | Includes micro milestones on a separate sheet and retains paise. |
| `src/client/platform/shell/AppShell.jsx` | Routes the new pages and directs the old Budget link to Budget home. |
| `src/server/app.js` | Registers Budget workflow resolvers. |
| `src/server/index.js` | Excludes uploaded evidence and SQLite files from development file watching. |
| `src/server/modules/bud/close.js` | Connects missing cost inputs to month close and escalation. |
| `src/server/modules/bud/home.js` | Aggregates the approved costs, proposed revisions, WBS warnings, work and quarter totals. |
| `src/server/modules/bud/index.js` | Registers and scopes the Budget API and idempotent commands. |
| `src/server/modules/bud/service.js` | Enforces baseline, ledger, approval, adjustment, phasing and change rules. |
| `src/server/modules/core/flags.js` | Includes the Budget feature in company setup. |
| `src/server/modules/core/reports.js` | Checks the report digest, scope, file details and single-record approvals when signing. |
| `src/server/modules/proj/index.js` | Registers the milestone payment table. |
| `src/server/modules/proj/milestones.js` | Validates and stores the milestone payment basis. |
| `src/server/modules/proj/reportCatalog.js` | Declares report columns, data permissions and chain assignments. |
| `src/server/modules/proj/reports.js` | Builds scoped report data and checks live rows, totals and download state. |
| `src/server/modules/proj/routes.js` | Mounts the report catalogue, data and pack print reads. |
| `src/server/modules/registry.js` | Registers Budget in the application. |
| `src/server/modules/ui/navigation.js` | Localises report and Budget navigation. |
| `src/server/modules/ui/routes.js` | Adds Budget work counts to the launchpad. |
| `src/server/modules/updates/dashboard.js` | Includes Budget data and close status in the dashboard standard. |
| `src/server/platform/workflow/chains.js` | Adds Finance to the Budget approval sequences. |
| `src/shared/i18n/locales/en/bud.js` | Provides English Budget labels. |
| `src/shared/i18n/locales/te/bud.js` | Provides Telugu Budget labels. |
| `src/shared/rupees.js` | Shares crore grouping and two-decimal rupee formatting. |
| `tests/bud-home.test.js` | Tests scope, tiles, changes, revised amounts, month close and escalation. |
| `tests/demo-two-projects.test.js` | Reconciles costs, reserve, change requests, budget approvals and replay. |
| `tests/foundation-home.test.js` | Checks home counts after adding Budget work. |
| `tests/foundation-start.test.js` | Updates fresh demo counts and workflow expectations. |
| `tests/proj-contract-summary.test.js` | Checks the extension history and unchanged dates while approval is pending. |
| `tests/proj-reports.test.js` | Tests every report definition, data sources, access and audited sign-off. |

## Verification

| Command | Result |
|---|---|
| npm run migrate | 94 migrations on a fresh database. An upgrade from prompt 124 applied the new migration. |
| npm run seed:demo twice | 66,081 rows including audit on a clean database and 966 on upgrade. Both replays wrote zero. |
| npm run erp:db-check | Both databases passed integrity, foreign keys, schema comparison, 94 migration checksums and the audit chain. There is no separate erp:schema-diff command. |
| npm run erp:migration-check | 61 passed. |
| npm run erp:db-lint | 248 tables passed. |
| npm run erp:permission-audit | 785 method and path pairs, 34 roles and 167 permissions passed. |
| node scripts/fullstack_smoke.mjs | All walks and audit chains passed. |
| npm run lint, npm run typecheck | Passed after adding initial milestone payment values and the report route kind. |
| npm run build, npm run erp:bundle-budget | Passed. |
| Focused Playwright | 37 of 39 passed initially. After correcting React key handling, both failed phone tests and the Budget phone suite passed. The separate report and Budget refresh passed all 6 cases. |
| npm test | 310 unit tests passed. The first Playwright run passed 391 of 399. All eight failures passed on a targeted rerun with the same device profiles. |
| npm run erp:route-check | 285 of 285 passed on the updated code. |

The first run caught an unsigned shell redirect, two out-of-date home assertions and five timeouts. Signed-in visitors retain the Budget redirect. The home tests now check the added BUD-0011 item by reference. Building and seeding isolated servers now have a separate timeout, preserving the browser action checks. The full run also reached the local watcher limit on uploaded evidence. Vite skips those files and local SQLite files, and the subsequent route run reported no watcher errors.

All 399 browser cases passed across the original run and targeted retries. The dedicated route pass included the Projects and Budget screens at 360, 390, 768 and 1280 px. The separate compact layout and shell visual tests also passed. The archive contains 72 views per width, 14 sample downloads, and check summaries.


## Screenshots

### Projects

| View | 360 | 390 | 768 | 1280 |
|---|---|---|---|---|
| GIS config | [360](fresh-ui/11-proj/126/116-gis-config-360.png) | [390](fresh-ui/11-proj/126/116-gis-config-390.png) | [768](fresh-ui/11-proj/126/116-gis-config-768.png) | [1280](fresh-ui/11-proj/126/116-gis-config-1280.png) |
| Issue | [360](fresh-ui/11-proj/126/116-issue-360.png) | [390](fresh-ui/11-proj/126/116-issue-390.png) | [768](fresh-ui/11-proj/126/116-issue-768.png) | [1280](fresh-ui/11-proj/126/116-issue-1280.png) |
| Issues | [360](fresh-ui/11-proj/126/116-issues-360.png) | [390](fresh-ui/11-proj/126/116-issues-390.png) | [768](fresh-ui/11-proj/126/116-issues-768.png) | [1280](fresh-ui/11-proj/126/116-issues-1280.png) |
| Map | [360](fresh-ui/11-proj/126/116-map-360.png) | [390](fresh-ui/11-proj/126/116-map-390.png) | [768](fresh-ui/11-proj/126/116-map-768.png) | [1280](fresh-ui/11-proj/126/116-map-1280.png) |
| Portfolio | [360](fresh-ui/11-proj/126/116-portfolio-360.png) | [390](fresh-ui/11-proj/126/116-portfolio-390.png) | [768](fresh-ui/11-proj/126/116-portfolio-768.png) | [1280](fresh-ui/11-proj/126/116-portfolio-1280.png) |
| Project 360 | [360](fresh-ui/11-proj/126/116-project-360-360.png) | [390](fresh-ui/11-proj/126/116-project-360-390.png) | [768](fresh-ui/11-proj/126/116-project-360-768.png) | [1280](fresh-ui/11-proj/126/116-project-360-1280.png) |
| Strip chart | [360](fresh-ui/11-proj/126/116-strip-chart-360.png) | [390](fresh-ui/11-proj/126/116-strip-chart-390.png) | [768](fresh-ui/11-proj/126/116-strip-chart-768.png) | [1280](fresh-ui/11-proj/126/116-strip-chart-1280.png) |
| Step 1 | [360](fresh-ui/11-proj/126/118-step-1-360.png) | [390](fresh-ui/11-proj/126/118-step-1-390.png) | [768](fresh-ui/11-proj/126/118-step-1-768.png) | [1280](fresh-ui/11-proj/126/118-step-1-1280.png) |
| Step 2 | [360](fresh-ui/11-proj/126/118-step-2-360.png) | [390](fresh-ui/11-proj/126/118-step-2-390.png) | [768](fresh-ui/11-proj/126/118-step-2-768.png) | [1280](fresh-ui/11-proj/126/118-step-2-1280.png) |
| Step 3 | [360](fresh-ui/11-proj/126/118-step-3-360.png) | [390](fresh-ui/11-proj/126/118-step-3-390.png) | [768](fresh-ui/11-proj/126/118-step-3-768.png) | [1280](fresh-ui/11-proj/126/118-step-3-1280.png) |
| Step 4 | [360](fresh-ui/11-proj/126/118-step-4-360.png) | [390](fresh-ui/11-proj/126/118-step-4-390.png) | [768](fresh-ui/11-proj/126/118-step-4-768.png) | [1280](fresh-ui/11-proj/126/118-step-4-1280.png) |
| Step 5 | [360](fresh-ui/11-proj/126/118-step-5-360.png) | [390](fresh-ui/11-proj/126/118-step-5-390.png) | [768](fresh-ui/11-proj/126/118-step-5-768.png) | [1280](fresh-ui/11-proj/126/118-step-5-1280.png) |
| Step 6 | [360](fresh-ui/11-proj/126/118-step-6-360.png) | [390](fresh-ui/11-proj/126/118-step-6-390.png) | [768](fresh-ui/11-proj/126/118-step-6-768.png) | [1280](fresh-ui/11-proj/126/118-step-6-1280.png) |
| Change | [360](fresh-ui/11-proj/126/119-change-360.png) | [390](fresh-ui/11-proj/126/119-change-390.png) | [768](fresh-ui/11-proj/126/119-change-768.png) | [1280](fresh-ui/11-proj/126/119-change-1280.png) |
| Contract | [360](fresh-ui/11-proj/126/119-contract-360.png) | [390](fresh-ui/11-proj/126/119-contract-390.png) | [768](fresh-ui/11-proj/126/119-contract-768.png) | [1280](fresh-ui/11-proj/126/119-contract-1280.png) |
| History | [360](fresh-ui/11-proj/126/119-history-360.png) | [390](fresh-ui/11-proj/126/119-history-390.png) | [768](fresh-ui/11-proj/126/119-history-768.png) | [1280](fresh-ui/11-proj/126/119-history-1280.png) |
| Money | [360](fresh-ui/11-proj/126/119-money-360.png) | [390](fresh-ui/11-proj/126/119-money-390.png) | [768](fresh-ui/11-proj/126/119-money-768.png) | [1280](fresh-ui/11-proj/126/119-money-1280.png) |
| Achievement | [360](fresh-ui/11-proj/126/120-achievement-360.png) | [390](fresh-ui/11-proj/126/120-achievement-390.png) | [768](fresh-ui/11-proj/126/120-achievement-768.png) | [1280](fresh-ui/11-proj/126/120-achievement-1280.png) |
| Micro | [360](fresh-ui/11-proj/126/120-micro-360.png) | [390](fresh-ui/11-proj/126/120-micro-390.png) | [768](fresh-ui/11-proj/126/120-micro-768.png) | [1280](fresh-ui/11-proj/126/120-micro-1280.png) |
| Payments | [360](fresh-ui/11-proj/126/120-payments-360.png) | [390](fresh-ui/11-proj/126/120-payments-390.png) | [768](fresh-ui/11-proj/126/120-payments-768.png) | [1280](fresh-ui/11-proj/126/120-payments-1280.png) |
| Register | [360](fresh-ui/11-proj/126/120-register-360.png) | [390](fresh-ui/11-proj/126/120-register-390.png) | [768](fresh-ui/11-proj/126/120-register-768.png) | [1280](fresh-ui/11-proj/126/120-register-1280.png) |
| Withholding | [360](fresh-ui/11-proj/126/120-withholding-360.png) | [390](fresh-ui/11-proj/126/120-withholding-390.png) | [768](fresh-ui/11-proj/126/120-withholding-768.png) | [1280](fresh-ui/11-proj/126/120-withholding-1280.png) |
| Amend | [360](fresh-ui/11-proj/126/121-amend-360.png) | [390](fresh-ui/11-proj/126/121-amend-390.png) | [768](fresh-ui/11-proj/126/121-amend-768.png) | [1280](fresh-ui/11-proj/126/121-amend-1280.png) |
| Terms | [360](fresh-ui/11-proj/126/121-terms-360.png) | [390](fresh-ui/11-proj/126/121-terms-390.png) | [768](fresh-ui/11-proj/126/121-terms-768.png) | [1280](fresh-ui/11-proj/126/121-terms-1280.png) |
| Ledger | [360](fresh-ui/11-proj/126/122-ledger-360.png) | [390](fresh-ui/11-proj/126/122-ledger-390.png) | [768](fresh-ui/11-proj/126/122-ledger-768.png) | [1280](fresh-ui/11-proj/126/122-ledger-1280.png) |
| Money | [360](fresh-ui/11-proj/126/122-money-360.png) | [390](fresh-ui/11-proj/126/122-money-390.png) | [768](fresh-ui/11-proj/126/122-money-768.png) | [1280](fresh-ui/11-proj/126/122-money-1280.png) |
| Create | [360](fresh-ui/11-proj/126/123-create-360.png) | [390](fresh-ui/11-proj/126/123-create-390.png) | [768](fresh-ui/11-proj/126/123-create-768.png) | [1280](fresh-ui/11-proj/126/123-create-1280.png) |
| Estimate | [360](fresh-ui/11-proj/126/123-estimate-360.png) | [390](fresh-ui/11-proj/126/123-estimate-390.png) | [768](fresh-ui/11-proj/126/123-estimate-768.png) | [1280](fresh-ui/11-proj/126/123-estimate-1280.png) |
| WBS | [360](fresh-ui/11-proj/126/123-wbs-360.png) | [390](fresh-ui/11-proj/126/123-wbs-390.png) | [768](fresh-ui/11-proj/126/123-wbs-768.png) | [1280](fresh-ui/11-proj/126/123-wbs-1280.png) |
| Billing | [360](fresh-ui/11-proj/126/124-billing-360.png) | [390](fresh-ui/11-proj/126/124-billing-390.png) | [768](fresh-ui/11-proj/126/124-billing-768.png) | [1280](fresh-ui/11-proj/126/124-billing-1280.png) |
| Bridge stage schedule | [360](fresh-ui/11-proj/126/124-bridge-360.png) | [390](fresh-ui/11-proj/126/124-bridge-390.png) | [768](fresh-ui/11-proj/126/124-bridge-768.png) | [1280](fresh-ui/11-proj/126/124-bridge-1280.png) |
| Handoff | [360](fresh-ui/11-proj/126/124-handoff-360.png) | [390](fresh-ui/11-proj/126/124-handoff-390.png) | [768](fresh-ui/11-proj/126/124-handoff-768.png) | [1280](fresh-ui/11-proj/126/124-handoff-1280.png) |
| Project reports | [360](fresh-ui/11-proj/126/125-reports-360.png) | [390](fresh-ui/11-proj/126/125-reports-390.png) | [768](fresh-ui/11-proj/126/125-reports-768.png) | [1280](fresh-ui/11-proj/126/125-reports-1280.png) |
| Action tracker | [360](fresh-ui/11-proj/126/action-tracker-360.png) | [390](fresh-ui/11-proj/126/action-tracker-390.png) | [768](fresh-ui/11-proj/126/action-tracker-768.png) | [1280](fresh-ui/11-proj/126/action-tracker-1280.png) |
| Assign action | [360](fresh-ui/11-proj/126/assign-action-360.png) | [390](fresh-ui/11-proj/126/assign-action-390.png) | [768](fresh-ui/11-proj/126/assign-action-768.png) | [1280](fresh-ui/11-proj/126/assign-action-1280.png) |
| Baseline compare | [360](fresh-ui/11-proj/126/baseline-compare-360.png) | [390](fresh-ui/11-proj/126/baseline-compare-390.png) | [768](fresh-ui/11-proj/126/baseline-compare-768.png) | [1280](fresh-ui/11-proj/126/baseline-compare-1280.png) |
| Baseline pack | [360](fresh-ui/11-proj/126/baseline-pack-360.png) | [390](fresh-ui/11-proj/126/baseline-pack-390.png) | [768](fresh-ui/11-proj/126/baseline-pack-768.png) | [1280](fresh-ui/11-proj/126/baseline-pack-1280.png) |
| Baseline packs | [360](fresh-ui/11-proj/126/baseline-packs-360.png) | [390](fresh-ui/11-proj/126/baseline-packs-390.png) | [768](fresh-ui/11-proj/126/baseline-packs-768.png) | [1280](fresh-ui/11-proj/126/baseline-packs-1280.png) |
| BOQ form | [360](fresh-ui/11-proj/126/boq-form-360.png) | [390](fresh-ui/11-proj/126/boq-form-390.png) | [768](fresh-ui/11-proj/126/boq-form-768.png) | [1280](fresh-ui/11-proj/126/boq-form-1280.png) |
| BOQ import | [360](fresh-ui/11-proj/126/boq-import-360.png) | [390](fresh-ui/11-proj/126/boq-import-390.png) | [768](fresh-ui/11-proj/126/boq-import-768.png) | [1280](fresh-ui/11-proj/126/boq-import-1280.png) |
| BOQ mapping | [360](fresh-ui/11-proj/126/boq-mapping-360.png) | [390](fresh-ui/11-proj/126/boq-mapping-390.png) | [768](fresh-ui/11-proj/126/boq-mapping-768.png) | [1280](fresh-ui/11-proj/126/boq-mapping-1280.png) |
| BOQ reports | [360](fresh-ui/11-proj/126/boq-reports-360.png) | [390](fresh-ui/11-proj/126/boq-reports-390.png) | [768](fresh-ui/11-proj/126/boq-reports-768.png) | [1280](fresh-ui/11-proj/126/boq-reports-1280.png) |
| Chart | [360](fresh-ui/11-proj/126/chart-360.png) | [390](fresh-ui/11-proj/126/chart-390.png) | [768](fresh-ui/11-proj/126/chart-768.png) | [1280](fresh-ui/11-proj/126/chart-1280.png) |
| Detail | [360](fresh-ui/11-proj/126/detail-360.png) | [390](fresh-ui/11-proj/126/detail-390.png) | [768](fresh-ui/11-proj/126/detail-768.png) | [1280](fresh-ui/11-proj/126/detail-1280.png) |
| From award | [360](fresh-ui/11-proj/126/from-award-360.png) | [390](fresh-ui/11-proj/126/from-award-390.png) | [768](fresh-ui/11-proj/126/from-award-768.png) | [1280](fresh-ui/11-proj/126/from-award-1280.png) |
| Home | [360](fresh-ui/11-proj/126/home-360.png) | [390](fresh-ui/11-proj/126/home-390.png) | [768](fresh-ui/11-proj/126/home-768.png) | [1280](fresh-ui/11-proj/126/home-1280.png) |
| Import preview | [360](fresh-ui/11-proj/126/import-preview-360.png) | [390](fresh-ui/11-proj/126/import-preview-390.png) | [768](fresh-ui/11-proj/126/import-preview-768.png) | [1280](fresh-ui/11-proj/126/import-preview-1280.png) |
| Location report | [360](fresh-ui/11-proj/126/location-report-360.png) | [390](fresh-ui/11-proj/126/location-report-390.png) | [768](fresh-ui/11-proj/126/location-report-768.png) | [1280](fresh-ui/11-proj/126/location-report-1280.png) |
| Locations | [360](fresh-ui/11-proj/126/locations-360.png) | [390](fresh-ui/11-proj/126/locations-390.png) | [768](fresh-ui/11-proj/126/locations-768.png) | [1280](fresh-ui/11-proj/126/locations-1280.png) |
| Meeting | [360](fresh-ui/11-proj/126/meeting-360.png) | [390](fresh-ui/11-proj/126/meeting-390.png) | [768](fresh-ui/11-proj/126/meeting-768.png) | [1280](fresh-ui/11-proj/126/meeting-1280.png) |
| Meetings | [360](fresh-ui/11-proj/126/meetings-360.png) | [390](fresh-ui/11-proj/126/meetings-390.png) | [768](fresh-ui/11-proj/126/meetings-768.png) | [1280](fresh-ui/11-proj/126/meetings-1280.png) |
| New milestone | [360](fresh-ui/11-proj/126/new-milestone-360.png) | [390](fresh-ui/11-proj/126/new-milestone-390.png) | [768](fresh-ui/11-proj/126/new-milestone-768.png) | [1280](fresh-ui/11-proj/126/new-milestone-1280.png) |
| Package form | [360](fresh-ui/11-proj/126/package-form-360.png) | [390](fresh-ui/11-proj/126/package-form-390.png) | [768](fresh-ui/11-proj/126/package-form-768.png) | [1280](fresh-ui/11-proj/126/package-form-1280.png) |
| Project | [360](fresh-ui/11-proj/126/project-360.png) | [390](fresh-ui/11-proj/126/project-390.png) | [768](fresh-ui/11-proj/126/project-768.png) | [1280](fresh-ui/11-proj/126/project-1280.png) |
| Projects | [360](fresh-ui/11-proj/126/projects-360.png) | [390](fresh-ui/11-proj/126/projects-390.png) | [768](fresh-ui/11-proj/126/projects-768.png) | [1280](fresh-ui/11-proj/126/projects-1280.png) |
| Risk | [360](fresh-ui/11-proj/126/risk-360.png) | [390](fresh-ui/11-proj/126/risk-390.png) | [768](fresh-ui/11-proj/126/risk-768.png) | [1280](fresh-ui/11-proj/126/risk-1280.png) |
| Risk dashboard | [360](fresh-ui/11-proj/126/risk-dashboard-360.png) | [390](fresh-ui/11-proj/126/risk-dashboard-390.png) | [768](fresh-ui/11-proj/126/risk-dashboard-768.png) | [1280](fresh-ui/11-proj/126/risk-dashboard-1280.png) |
| Risk form | [360](fresh-ui/11-proj/126/risk-form-360.png) | [390](fresh-ui/11-proj/126/risk-form-390.png) | [768](fresh-ui/11-proj/126/risk-form-768.png) | [1280](fresh-ui/11-proj/126/risk-form-1280.png) |
| Risks | [360](fresh-ui/11-proj/126/risks-360.png) | [390](fresh-ui/11-proj/126/risks-390.png) | [768](fresh-ui/11-proj/126/risks-768.png) | [1280](fresh-ui/11-proj/126/risks-1280.png) |
| Setup progress | [360](fresh-ui/11-proj/126/setup-progress-360.png) | [390](fresh-ui/11-proj/126/setup-progress-390.png) | [768](fresh-ui/11-proj/126/setup-progress-768.png) | [1280](fresh-ui/11-proj/126/setup-progress-1280.png) |
| Stakeholders | [360](fresh-ui/11-proj/126/stakeholders-360.png) | [390](fresh-ui/11-proj/126/stakeholders-390.png) | [768](fresh-ui/11-proj/126/stakeholders-768.png) | [1280](fresh-ui/11-proj/126/stakeholders-1280.png) |
| Team | [360](fresh-ui/11-proj/126/team-360.png) | [390](fresh-ui/11-proj/126/team-390.png) | [768](fresh-ui/11-proj/126/team-768.png) | [1280](fresh-ui/11-proj/126/team-1280.png) |
| Version | [360](fresh-ui/11-proj/126/version-360.png) | [390](fresh-ui/11-proj/126/version-390.png) | [768](fresh-ui/11-proj/126/version-768.png) | [1280](fresh-ui/11-proj/126/version-1280.png) |
| Versions | [360](fresh-ui/11-proj/126/versions-360.png) | [390](fresh-ui/11-proj/126/versions-390.png) | [768](fresh-ui/11-proj/126/versions-768.png) | [1280](fresh-ui/11-proj/126/versions-1280.png) |
| WBS | [360](fresh-ui/11-proj/126/wbs-360.png) | [390](fresh-ui/11-proj/126/wbs-390.png) | [768](fresh-ui/11-proj/126/wbs-768.png) | [1280](fresh-ui/11-proj/126/wbs-1280.png) |
| Wizard | [360](fresh-ui/11-proj/126/wizard-360.png) | [390](fresh-ui/11-proj/126/wizard-390.png) | [768](fresh-ui/11-proj/126/wizard-768.png) | [1280](fresh-ui/11-proj/126/wizard-1280.png) |
| Work package | [360](fresh-ui/11-proj/126/work-package-360.png) | [390](fresh-ui/11-proj/126/work-package-390.png) | [768](fresh-ui/11-proj/126/work-package-768.png) | [1280](fresh-ui/11-proj/126/work-package-1280.png) |
| Work packages | [360](fresh-ui/11-proj/126/work-packages-360.png) | [390](fresh-ui/11-proj/126/work-packages-390.png) | [768](fresh-ui/11-proj/126/work-packages-768.png) | [1280](fresh-ui/11-proj/126/work-packages-1280.png) |

### Budget

| View | 360 | 390 | 768 | 1280 |
|---|---|---|---|---|
| Transfer approval | [360](fresh-ui/12-bud/128-change-360.png) | [390](fresh-ui/12-bud/128-change-390.png) | [768](fresh-ui/12-bud/128-change-768.png) | [1280](fresh-ui/12-bud/128-change-1280.png) |
| Resource costs and cash flow | [360](fresh-ui/12-bud/128-charts-360.png) | [390](fresh-ui/12-bud/128-charts-390.png) | [768](fresh-ui/12-bud/128-charts-768.png) | [1280](fresh-ui/12-bud/128-charts-1280.png) |
| Budget home | [360](fresh-ui/12-bud/128-home-360.png) | [390](fresh-ui/12-bud/128-home-390.png) | [768](fresh-ui/12-bud/128-home-768.png) | [1280](fresh-ui/12-bud/128-home-1280.png) |
| Budget revision | [360](fresh-ui/12-bud/128-review-360.png) | [390](fresh-ui/12-bud/128-review-390.png) | [768](fresh-ui/12-bud/128-review-768.png) | [1280](fresh-ui/12-bud/128-review-1280.png) |

Visual approval: approved by the owner
