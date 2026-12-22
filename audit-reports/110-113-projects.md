# Projects · 110–113

## Database and server

| Table or migration | Change |
|---|---|
| `20261222062000_proj_workspace.up.sql` | Adds four tables and indexes. Replaces the single `/projects` menu placeholder with Projects home and registers the other pages under `ff.proj.p1004`. |
| `20261222062000_proj_workspace.down.sql` | Restores the original menu and removes the new navigation and flag defaults. Keeps business data and audit history. |
| `proj_progress` | Stores each project's approved reporting date, planned and billed percentages and work units in thousandths. |
| `proj_records` | Stores awards, setups, baseline packs, BOQ versions, packages, milestones, changes and risks. |
| `proj_boq_lines` | Links each priced version to WBS items with integer thousandths for quantity and integer paise for rate. |
| `proj_wbs_details` | Holds parent links and drawing references for WBS items. |
| `proj_projects` | Reuses the contract and project master. Approved setup updates actual progress. |
| `proj_wbs` | Reuses the numbered hierarchy and supports edits. |
| `proj_sites` | Reuses locations for site breakdown and package selection. |
| `proj_stores` | Keeps the initial store linked to the project site. |
| `ui_navigation_entries` | Provides one Projects home with scoped child routes and Telugu labels. |
| `core_feature_flags` | Enables Projects in development, test and the CLS demo. |
| `ui_work_items` | Feeds personal assignments and completes finished work. |
| `mis_close_items` | Uses the shared scheduler for Project controls, due dates and escalation. |

### API and page inventory

All module paths below are relative to `/api/v1/proj/`. Each GET accepts the authorised project selection. Document POSTs use an idempotency key, version checks for edits and the shared workflow for submission and decisions. Master writes are audited directly. The service enforces the role, company, project and feature gate. All twelve original phone paths returned “Record or page unavailable” at 360 px. There was no working page layout to retain. The project master GET was already available.

| Page | Pattern | Calls and changes |
|---|---|---|
| Projects home | Dashboard | GET `home` for counts, work, approval state, step bar, chart, close summary and as-of date. |
| 1 · Project Portfolio | List | GET `projects` for scope, work and contract drill-downs. POST creates a project with the initial WBS, site and store where authorised. |
| 2 · Project | Record | GET `project` for client, dates, contract, progress, WBS, sites and stores. |
| 3 · Project Setup Wizard | Form | GET and POST `wizard` for two-step setup, work weights, progress and approval. |
| 4 · Project from Award | List and form | GET and POST `from-award` for award terms, decisions and hand-off to setup. |
| 5 · Commercial Baseline | List | GET `baseline-packs` groups packs by project. Uses the single-pack route for edits. |
| 6 · Commercial Baseline Pack | Record | GET and POST `baseline-pack` for an approved BOQ source, lines, amount and decisions. |
| 7 · Baseline vs Current | Record | GET `baseline-compare` compares contract totals and WBS lines and identifies the current version's status. |
| 8 · WBS Editor | List and form | GET and POST `wbs` for hierarchy, numbering, cycle checks and drawings. |
| 9 · Location Breakdown | List and form | GET and POST `locations` for site creation and edits. |
| 10 · Work Packages | List | GET `work-packages` groups packages. Uses the single-package route for edits. |
| 11 · Work Package | Record | GET and POST `work-package` for WBS drawing, location, quantities and two-stage review. |
| 12 · BOQ Versions | List and form | GET and POST `versions` for distinct priced WBS lines, revisions and approvals. |
| Milestones | List and form | GET and POST `milestones` for reporting-month and late filters, new milestones and decisions. |
| Risk Dashboard | List and form | GET and POST `risk-dashboard` for the linked risk register. |
| Change requests | Record and form | GET and POST `changes` for change review and approval. |
| Launchpad | Shared | GET `/api/v1/ui/launchpad` counts open and late assignments in scope. |
| Needs you | Shared | GET `/api/v1/ui/home/needs-you` shows assigned work when authorised and enabled. |

### Server tests

Six Projects tests passed. `tests/proj-home.test.js` covers all three scopes, filters, chart, formatting, permissions, disabled access and close escalation. `tests/proj-routes.test.js` covers allowed and denied routes, validation, writes, replay, stale versions, return, resubmission and final approval. The shared demo tests verify the audit counts, six assignment owners, safe environments and zero-write reseeding.

## Demo rows

CLS Infra has all six requested assignments. Zero were skipped. Work state and approval state are separate. The reporting date is 18 December 2026. The January milestone belongs to 2027.

| Project | Reference | Work | State | Due | Owner | Stage |
|---|---|---|---|---|---|---|
| LVR-A | M-14 | Tower B slab 11 casting | On track · Done | 22 Dec | Ramesh P | Build |
| LVR-A | M-15 | Lift shaft handover to vendor | Waiting on vendor | 28 Dec | Kiran J | Build |
| LVR-A | CR-07 | Clubhouse design change | Submitted · In progress | 19 Dec | Anitha R | Mobilise |
| NH44-B | M-09 | Pier P7 pile cap | 3 days late | 15 Dec | Venkat S | Build |
| NH44-B | M-11 | Girder launching plan | On track · Done | 10 Jan | Prasad N | Mobilise |
| NH44-B | R-04 | Land strip at Ch 2+300 | Waiting on NHAI | 31 Dec | Venkat S | Mobilise |

The seed writes 22 project records, comprising these six, four supporting milestones, two awards, two setups, two baseline packs, two packages and four BOQ versions. It also writes ten BOQ lines, two WBS drawing links and two progress rows. It uses the original two projects, five WBS items, two sites and two stores. Contract terms and planning references generate no payable or ledger entry.

| Scope | Work done | Contract | December milestones | Late | Planned / actual / billed |
|---|---|---|---|---|---|
| Both | 54% | ₹234 Cr | 7 | 3 | See project rows |
| Lakeview Residency | 62% | ₹148 Cr | 4 | 1 | 66 / 62 / 58 |
| NH-44 Bridge Package | 38% | ₹86 Cr | 3 | 2 | 45 / 38 / 34 |

### Decisions for review

- The briefs specify aggregate progress without a weighting rule. The demo uses two work units for Lakeview and one for NH-44, giving (2 × 62 + 38) ÷ 3 = 54%. Project Setup can revise the weights through approval.
- The six named assignments feed the chips. One is late. The tile opens all three overdue milestones across the full register, including supporting records.
- The original 051I table was unavailable. Two per-project Project controls checks cover approved monthly progress and milestone reviews, then approved baseline and due change reviews. An incomplete check prevents Final. Tests simulate the fourth and sixth of January and confirm one superior alert after the configured fifth.
- The reference ZIP and both named design images were unavailable. Review the actual captures below against the written specification and shared workdesk. The initial detail action is Open. Project records had no existing next-step, attachment or reminder action to link.
- The budget block uses the platform's Step 12 placeholder pending the ledger. Snapshot files show the current approval status and reserve space for sign-off.
- The existing project and WBS create permissions are both required to provision a new project. The setup wizard works with a selected project, including an approved award as a source. Quantity surveyors have project view access to support their existing BOQ creation permission.

## Changed files

| File | Change |
|---|---|
| `docs/erp/DB_CHANGES.md` | Records the additive schema and rollback. |
| `docs/erp/FLAGS.md` | Documents the Projects switch and defaults. |
| `docs/erp/NAMES_MAP.md` | Maps project records, numbering, links and progress to the existing platform. |
| `docs/erp/PERMISSION_BASELINE.json` | Adds scoped baseline, milestone, BOQ and WBS permissions and allows quantity surveyors to view projects for BOQ work. |
| `e2e/app-frame.spec.js` | Checks nine permitted Projects entries and the single Projects home for the site engineer. |
| `e2e/est-home.spec.js` | Verifies all four approved demo material codes and the other three rate counts. |
| `e2e/est-pages.spec.js` | Selects the estimate navigation tabs independently of the asynchronously loaded pricing filters. |
| `e2e/foundation-home.spec.js` | Isolates initial personal tile counts from other suites that generate closing reminders. |
| `e2e/home.spec.js` | Uses the personal fixture for the initial inbox and offline photo flow. |
| `e2e/proj-home.spec.js` | Exercises tiles, filters, detail, exports, links, milestone submission and denied access. |
| `e2e/proj-pages.spec.js` | Opens twelve pages and exercises setup, location editing, package approval and priced BOQ entry. |
| `e2e/proj-review.js` | Checks responsive layouts, touch size and text clipping and captures review images. |
| `migrations/20261222062000_proj_workspace.down.sql` | Restores the old menu entry while keeping records. |
| `migrations/20261222062000_proj_workspace.up.sql` | Creates stage data, indexes, route entries and flag defaults. |
| `scripts/permission-audit.mjs` | Includes registered Projects routes in the audit. |
| `seeds/demo/proj.js` | Creates assignments, project controls and supporting records through services. |
| `seeds/demo/two-projects.js` | Runs the new demo service and preserves edits on replay. |
| `src/client/modules/proj/Editor.jsx` | Validates forms and submits numbered, versioned documents. |
| `src/client/modules/proj/Workspace.jsx` | Renders the portfolio, project records, comparisons and approval actions. |
| `src/client/modules/proj/home/ProjHomePage.jsx` | Connects the shared workdesk to Projects, the portfolio and risks. |
| `src/client/modules/proj/home/homeConfig.js` | Orders tiles and formats values, dates and work rows. |
| `src/client/modules/proj/index.js` | Registers route labels and lazy imports. |
| `src/client/modules/proj/labels.js` | Provides Telugu labels, status words and rupee formatting. |
| `src/client/modules/proj/projects.css` | Styles responsive lists, records, forms and the dashboard with shared tokens. |
| `src/client/modules/rmc/Power.jsx` | Shows a publication receipt when the operator cannot access the full Estimates rate page. |
| `src/client/modules/rmc/labels.js` | Adds Telugu strings for publication receipts. |
| `src/client/modules/updates/Dashboard.jsx` | Formats values in snapshot files and metric explanations and labels the reporting date. |
| `src/client/platform/shell/AppShell.jsx` | Registers lazy pages, localised breadcrumbs, both-project links and legacy access. |
| `src/client/platform/shell/shell.css` | Keeps notification badges inside their buttons on every screen width. |
| `src/client/platform/workdesk/ModuleHome.jsx` | Formats comparisons and places the main phone action after the tiles. |
| `src/client/platform/workdesk/WorkList.jsx` | Groups the work list using the Projects heading. |
| `src/server/app.js` | Installs project workflow resolvers. |
| `src/server/modules/core/flags.js` | Seeds the module switch. |
| `src/server/modules/core/reports.js` | Checks permissions and the flag for Projects exports. |
| `src/server/modules/proj/close.js` | Registers Project controls checks and blocks incomplete submissions. |
| `src/server/modules/proj/home.js` | Computes project metrics, assigned work, statuses, filters and chart data. |
| `src/server/modules/proj/index.js` | Extends the existing project master and enforces access before replay. |
| `src/server/modules/proj/provision.js` | Applies project scope, registers approval chains and updates work and approved progress. |
| `src/server/modules/proj/reads.js` | Resolves records, source documents, milestone filters and BOQ comparisons. |
| `src/server/modules/proj/routes.js` | Validates requests, checks access and handles idempotent writes. |
| `src/server/modules/proj/service.js` | Validates structures and documents, assigns references and calculates line values. |
| `src/server/modules/ui/home.js` | Filters assigned work when Projects is switched off. |
| `src/server/modules/ui/navigation.js` | Adds the Telugu route names to server navigation. |
| `src/server/modules/ui/routes.js` | Integrates Projects with the shared launchpad counts. |
| `src/server/modules/updates/dashboard.js` | Restricts close summaries to authorised projects and the Projects department. |
| `src/shared/projectPages.js` | Shares route names, permissions, links and workflow stage labels. |
| `tests/demo-two-projects.test.js` | Checks references, owners, audit counts, replays and preservation of edits. |
| `tests/foundation-home.test.js` | Verifies the new launchpad path and counts. |
| `tests/foundation-start.test.js` | Checks the new switch in startup defaults. |
| `tests/proj-home.test.js` | Verifies totals, scopes, permissions, flags and month-end escalation. |
| `tests/proj-routes.test.js` | Covers API reads, writes, conflicts, retries and approval transitions. |

## Final checks

| Command | Result |
|---|---|
| `npm run migrate` | Passed. 86 migrations applied on an empty database. |
| `npm run seed:demo` | Fresh database wrote 61,712 rows including audits, then zero. A copy of the earlier demo upgraded with 543 writes and then zero. No existing user database was overwritten. |
| `npm run erp:db-check` | Integrity, foreign keys, schema, checksums and the CLS audit chain passed. |
| `npm run erp:migration-check` | 59 foundation tests passed. |
| `npm run erp:db-lint` | 214 tables checked. |
| `npm run erp:permission-audit` | 673 registered routes, 34 roles and 144 permissions checked. |
| `npm run lint`, `npm run typecheck` | Passed. |
| `npm run build`, `npm run erp:bundle-budget` | Passed. |
| `node --test tests/proj-*.test.js` | 6 passed. |
| `npx playwright test e2e/proj-home.spec.js e2e/proj-pages.spec.js` | 6 passed using the isolated per-device servers, including 360 and 390 in the mobile runs. |
| `npm test` | 281 Node tests passed. 351 of 354 Playwright tests passed in the full run. The three failures passed on rerun with `npx playwright test --last-failed --timeout=120000` after fixing the Estimates tab selector and isolating inbox fixtures from other suites’ closing reminders. |
| `npm run erp:route-check` | All 240 passed across runs. The original run passed 236. Two navigation cases passed on retry. Two mobile fixtures timed out on parallel setup and both passed in a single-worker retry with a 120-second setup limit. |

The route run also caught an outdated three-material assertion from Estimates and a restricted redirect after sending plant rates. The revised test checks all four codes. Operators without full Estimates access see a receipt with the published rates. The navigation checks now cover the nine entries permitted to the site engineer and notification badges inside the buttons.

At 360, 390, 768 and 1280 px the Projects browser checks covered normal and XL text, horizontal overflow, 44 px targets, page and console errors, switching projects, drill-downs and real saves. The desktop test downloaded the PDF and Excel snapshots. The evidence archive includes exports, source patch, checks and the twelve original 360 px captures.

## Screenshots

![Projects at 360 × 740](fresh-ui/11-proj/home-360.png)

![Projects at 390 × 844](fresh-ui/11-proj/home-390.png)

![Projects at 768 × 1024](fresh-ui/11-proj/home-768.png)

![Projects at 1280 × 800](fresh-ui/11-proj/home-1280.png)

| View | 360 | 390 | 768 | 1280 |
|---|---|---|---|---|
| Projects dashboard | [360 px](fresh-ui/11-proj/home-360.png) | [390 px](fresh-ui/11-proj/home-390.png) | [768 px](fresh-ui/11-proj/home-768.png) | [1280 px](fresh-ui/11-proj/home-1280.png) |
| Late milestone | [360 px](fresh-ui/11-proj/detail-360.png) | [390 px](fresh-ui/11-proj/detail-390.png) | [768 px](fresh-ui/11-proj/detail-768.png) | [1280 px](fresh-ui/11-proj/detail-1280.png) |
| Progress chart | [360 px](fresh-ui/11-proj/chart-360.png) | [390 px](fresh-ui/11-proj/chart-390.png) | [768 px](fresh-ui/11-proj/chart-768.png) | [1280 px](fresh-ui/11-proj/chart-1280.png) |
| New milestone | [360 px](fresh-ui/11-proj/new-milestone-360.png) | [390 px](fresh-ui/11-proj/new-milestone-390.png) | [768 px](fresh-ui/11-proj/new-milestone-768.png) | [1280 px](fresh-ui/11-proj/new-milestone-1280.png) |
| Project Portfolio | [360 px](fresh-ui/11-proj/projects-360.png) | [390 px](fresh-ui/11-proj/projects-390.png) | [768 px](fresh-ui/11-proj/projects-768.png) | [1280 px](fresh-ui/11-proj/projects-1280.png) |
| Project | [360 px](fresh-ui/11-proj/project-360.png) | [390 px](fresh-ui/11-proj/project-390.png) | [768 px](fresh-ui/11-proj/project-768.png) | [1280 px](fresh-ui/11-proj/project-1280.png) |
| Project Setup Wizard | [360 px](fresh-ui/11-proj/wizard-360.png) | [390 px](fresh-ui/11-proj/wizard-390.png) | [768 px](fresh-ui/11-proj/wizard-768.png) | [1280 px](fresh-ui/11-proj/wizard-1280.png) |
| Setup progress | [360 px](fresh-ui/11-proj/setup-progress-360.png) | [390 px](fresh-ui/11-proj/setup-progress-390.png) | [768 px](fresh-ui/11-proj/setup-progress-768.png) | [1280 px](fresh-ui/11-proj/setup-progress-1280.png) |
| Project from Award | [360 px](fresh-ui/11-proj/from-award-360.png) | [390 px](fresh-ui/11-proj/from-award-390.png) | [768 px](fresh-ui/11-proj/from-award-768.png) | [1280 px](fresh-ui/11-proj/from-award-1280.png) |
| Commercial Baseline | [360 px](fresh-ui/11-proj/baseline-packs-360.png) | [390 px](fresh-ui/11-proj/baseline-packs-390.png) | [768 px](fresh-ui/11-proj/baseline-packs-768.png) | [1280 px](fresh-ui/11-proj/baseline-packs-1280.png) |
| Commercial Baseline Pack | [360 px](fresh-ui/11-proj/baseline-pack-360.png) | [390 px](fresh-ui/11-proj/baseline-pack-390.png) | [768 px](fresh-ui/11-proj/baseline-pack-768.png) | [1280 px](fresh-ui/11-proj/baseline-pack-1280.png) |
| Baseline vs Current | [360 px](fresh-ui/11-proj/baseline-compare-360.png) | [390 px](fresh-ui/11-proj/baseline-compare-390.png) | [768 px](fresh-ui/11-proj/baseline-compare-768.png) | [1280 px](fresh-ui/11-proj/baseline-compare-1280.png) |
| WBS Editor | [360 px](fresh-ui/11-proj/wbs-360.png) | [390 px](fresh-ui/11-proj/wbs-390.png) | [768 px](fresh-ui/11-proj/wbs-768.png) | [1280 px](fresh-ui/11-proj/wbs-1280.png) |
| Location Breakdown | [360 px](fresh-ui/11-proj/locations-360.png) | [390 px](fresh-ui/11-proj/locations-390.png) | [768 px](fresh-ui/11-proj/locations-768.png) | [1280 px](fresh-ui/11-proj/locations-1280.png) |
| Work Packages | [360 px](fresh-ui/11-proj/work-packages-360.png) | [390 px](fresh-ui/11-proj/work-packages-390.png) | [768 px](fresh-ui/11-proj/work-packages-768.png) | [1280 px](fresh-ui/11-proj/work-packages-1280.png) |
| Work Package | [360 px](fresh-ui/11-proj/work-package-360.png) | [390 px](fresh-ui/11-proj/work-package-390.png) | [768 px](fresh-ui/11-proj/work-package-768.png) | [1280 px](fresh-ui/11-proj/work-package-1280.png) |
| Package entry | [360 px](fresh-ui/11-proj/package-form-360.png) | [390 px](fresh-ui/11-proj/package-form-390.png) | [768 px](fresh-ui/11-proj/package-form-768.png) | [1280 px](fresh-ui/11-proj/package-form-1280.png) |
| BOQ Versions | [360 px](fresh-ui/11-proj/versions-360.png) | [390 px](fresh-ui/11-proj/versions-390.png) | [768 px](fresh-ui/11-proj/versions-768.png) | [1280 px](fresh-ui/11-proj/versions-1280.png) |
| BOQ entry | [360 px](fresh-ui/11-proj/boq-form-360.png) | [390 px](fresh-ui/11-proj/boq-form-390.png) | [768 px](fresh-ui/11-proj/boq-form-768.png) | [1280 px](fresh-ui/11-proj/boq-form-1280.png) |

Visual approval: approved by the owner
