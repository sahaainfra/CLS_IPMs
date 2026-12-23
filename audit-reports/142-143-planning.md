# 142 and 143 · Planning records and dashboard

## Database and server

- `20261223150000_planning.up.sql` adds the Planning tables, indexes, workflow versions and navigation entries.
- `20261223150000_planning.down.sql` restores navigation and removes untouched switches while preserving history.
- `plan_documents` holds numbered schedules, baselines, weekly plans and delays, with approval status.
- `plan_calendars` stores the weekly rest day and holidays.
- `plan_activities` records WBS codes, dates, milestones, quantities, critical status and progress state.
- `plan_links` records predecessor and successor codes per schedule.
- `plan_constraints` records owners, due dates and references to budget decisions.
- `plan_commitments` records weekly completion and reasons for missed commitments.
- `plan_progress` records cumulative completion in basis points.
- `wf_definitions` holds review chains with conditional Finance, first-step resubmission and distinct reviewers.
- `ui_navigation_entries` makes the dashboard the Planning entry point.

### API under /api/v1

| Method and path | Purpose |
|---|---|
| GET plan/home | Scoped tiles, work, chart series, project and chip counts, approval steps and as-of time |
| GET plan/schedules | Programme versions and status |
| GET plan/baselines | Revisions, protocol and permitted cost impact |
| GET plan/weekly-plans | Commitments, misses and PPC |
| GET plan/delays | Delay dates, cause, impact and decisions |
| GET plan/lookahead/board | Six weeks of activities and readiness |
| GET plan/constraints | Material, drawing and other holds |
| GET plan/activities | WBS and milestone activity records |
| GET plan/dependencies | Schedule links |
| GET plan/calendars | Working calendars |
| GET plan/progress | Dated actuals |
| POST plan/progress | Authorized cumulative updates with replay protection |
| GET ui/launchpad | Planning totals by accessible project |
| GET ui/home/needs-you | Existing workflow feed includes BL/00004 for Finance |
| POST core/report-signoffs | Authorized Planning snapshot sign-off |
| GET bud/compare | Planning cost-head comparison restricted to budget readers |

### Verification

All three focused Node tests passed. The seed test checks replay, all 603 dependency dates, four baseline revisions, conditional Finance, EOT amounts, evidence counts, delay approval and PPC. Home tests check the two projects separately and together, access denials, the task feed, the launchpad and repeat progress requests.

| Measure | Lakeview | NH-44 |
|---|---|---|
| Forecast versus contract | 21 Sep 2027, 9 days early | 2 Feb 2028, 33 days late |
| Activities / links / critical | 286 / 341 / 38 | 214 / 262 / 31 |
| Done / active / not started | 168 / 34 / 84 | 121 / 22 / 71 |
| At risk | 1 of 4 | 4 of 5 |
| Ready | 55 of 64 | 32 of 38 |
| Planned / actual | 61% / 59.40% | 46.20% / 39.70% |
| Closed week PPC | 82% | 71% |
| Baseline in force | Rev 1 | Rev 0 |

Both projects together have 87 ready activities out of 102, five milestones at risk, two blocked material lines and one waiting decision. The NH-44 extension remains with Lakshmi V in cycle two. The contract finish stays at 31 Dec 2027 until approval.

## Changed files

| File | Purpose |
|---|---|
| src/server/modules/plan/service.js | Scope, numbers, graph calculation, approvals, gate, evidence and progress |
| src/server/modules/plan/home.js | Per-project and combined figures |
| src/server/modules/plan/index.js | Route registration and validation |
| src/server/modules/plan/phasing.js | Approved schedule weights for Budget |
| src/server/modules/registry.js | Registers the module |
| src/server/app.js | Installs workflow and file resolvers |
| src/server/platform/workflow/chains.js | Planning routes and conditional Finance |
| src/server/modules/core/files/service.js | Restricted demo PNG ingestion |
| src/server/modules/core/flags.js | Planning feature switch |
| src/server/modules/core/reports.js | Checks snapshot rights |
| src/server/modules/updates/dashboard.js | Omits the obsolete budget placeholder |
| src/server/modules/ui/navigation.js | Telugu navigation label |
| src/server/modules/ui/routes.js | Launchpad counts |
| seeds/demo/plan.js | Project programmes, demo reviewers, histories and evidence |
| seeds/demo/plan-images/ | Labelled sample illustrations for weekly work and flood records |
| seeds/demo/numbering.js | Schedule, weekly, delay and baseline series |
| seeds/demo/two-projects.js | Runs Planning after Budget |
| src/client/platform/shell/AppShell.jsx | Loads Planning pages |
| src/client/modules/plan/index.js | Registers guarded routes |
| src/client/modules/plan/home/PlanHomePage.jsx | Connects the dashboard to its configuration |
| src/client/modules/plan/home/homeConfig.js | Tile labels, date formatting and work mapping |
| src/client/modules/plan/home/ModuleHome.jsx | Scope switch, filters, approvals, registers, progress and charts |
| src/client/modules/plan/home/plan.css | Responsive cards, targets and status styling |
| src/shared/i18n/locales/en/plan.js | English dashboard labels |
| src/shared/i18n/locales/te/plan.js | Telugu dashboard labels |
| docs/erp/DB_CHANGES.md | Planning migration entry |
| docs/erp/FLAGS.md | Planning enablement |
| docs/erp/PERMISSION_BASELINE.json | Planning permission inventory |
| scripts/permission-audit.mjs | Includes Planning routes |
| tests/foundation-start.test.js | Migration and audit counts |
| tests/foundation-auth.test.js | Includes the three new reviewers |
| tests/foundation-files.test.js | Separates meter photos from Planning evidence |
| e2e/record-files.spec.js | Waits for initial requests before going offline |
| tests/foundation-numbering.test.js | Verifies the slash-delimited schedule series |
| tests/demo-two-projects.test.js | Expected issued numbers |
| tests/plan-demo-rows.test.js | Checks seeded decisions and schedule metrics |
| tests/plan-home.test.js | Checks dashboard, access, formatting and updates |
| e2e/plan-home.spec.js | Scope, filtering, Finance and denied access |
| e2e/plan-pages.spec.js | Weekly, milestones, material, schedule and look-ahead views |

The dashboard uses the existing workdesk components, standard overview, approval protocol and file service. The sample programme uses a longest-duration dependency path, Sunday rest days and specified national and state holidays. Sample curves and activities are generated demo data. The attached files are labelled illustrations and demo PDFs. No actual site photos or design reference pictures were supplied for comparison.

## Final checks

- Fresh migration and DB lint passed with 98 migrations and 260 tables. There is no erp:schema-diff script.
- The demo seed wrote 72,081 rows including audit, then zero on replay.
- The permission audit checked 836 method and path pairs, 34 roles and 182 permissions.
- Lint, type checking and production build passed. The bundler warned about module directives.
- All 62 migration checks and all 330 unit tests passed. The full-stack smoke walk passed with audit verification.
- All 447 distinct Playwright cases passed across the initial run, reruns and resumed desktop run. The offline photo test now waits for outstanding requests and passed on all three profiles. The browser suite includes route checks at 360, 390, 768 and 1280 px with enlarged text. The unit and Playwright phases ran separately.

## Screenshots

| View | 360 px | 390 px | 1280 px |
|---|---|---|---|
| finance | [360](fresh-ui/13-plan/finance-360.png) | [390](fresh-ui/13-plan/finance-390.png) | [1280](fresh-ui/13-plan/finance-1280.png) |
| home | [360](fresh-ui/13-plan/home-360.png) | [390](fresh-ui/13-plan/home-390.png) | [1280](fresh-ui/13-plan/home-1280.png) |
| lookahead-register | [360](fresh-ui/13-plan/lookahead-register-360.png) | — | [1280](fresh-ui/13-plan/lookahead-register-1280.png) |
| material-register | [360](fresh-ui/13-plan/material-register-360.png) | — | [1280](fresh-ui/13-plan/material-register-1280.png) |
| milestones-register | [360](fresh-ui/13-plan/milestones-register-360.png) | — | [1280](fresh-ui/13-plan/milestones-register-1280.png) |
| schedule | [360](fresh-ui/13-plan/schedule-360.png) | [390](fresh-ui/13-plan/schedule-390.png) | [1280](fresh-ui/13-plan/schedule-1280.png) |
| schedule-register | [360](fresh-ui/13-plan/schedule-register-360.png) | — | [1280](fresh-ui/13-plan/schedule-register-1280.png) |
| weekly-register | [360](fresh-ui/13-plan/weekly-register-360.png) | — | [1280](fresh-ui/13-plan/weekly-register-1280.png) |

Visual approval: approved by the owner
