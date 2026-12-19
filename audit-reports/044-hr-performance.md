# 044 · Training setup and performance · Pages 55–60

## Database and API

These three consecutive prompts share one migration and one set of checks. The migration is applied once.

| Object | Change |
|---|---|
| `migrations/20261219230000_hr_development.up.sql` | Adds document and attendance storage with project and person keys, checks, indexes and versions. |
| `migrations/20261219230000_hr_development.down.sql` | Drops attendance first and then documents. Export both before rollback. Existing personnel, licence and workflow history survive. |
| `hr_staff_documents` | Stores employee requests, course definitions, session dates and venues, goals and appraisals. Creation keys are unique per company and actor. |
| `hr_training_attendance` | Records a single booking or attendance outcome and skill level per session and staff member. |
| `hr_people` | Supplies eligible employees. |
| `hr_punch_profiles` | Identifies the employee for My Performance. |
| `GET /api/v1/hr/training/setup` | Lists course requirements, mandatory status and review stages. |
| `POST /api/v1/hr/training/setup` | Creates a course requirement with a retry key. |
| `PUT /api/v1/hr/training/setup/:id` | Updates the course requirement after a version and project check. |
| `POST /api/v1/hr/training/setup/:id/submit` | Submits the course requirement to the project manager and HR. |
| `GET /api/v1/hr/performance` | Returns personal goals, quantities and calculated progress. |
| `GET /api/v1/hr/performance/team` | Returns approved project goals and progress. |
| `GET /api/v1/hr/performance/goals` | Returns scoped goal drafts, approved goals, employee choices and measures. |
| `POST /api/v1/hr/performance/goals` | Creates a goal with a retry key. |
| `PUT /api/v1/hr/performance/goals/:id` | Updates the goal after a version and project check. |
| `POST /api/v1/hr/performance/goals/:id/submit` | Submits the goal to the project manager and HR. |
| `PUT /api/v1/hr/performance/goals/:id/progress` | Updates achievement on an approved goal with a version check. |
| `GET /api/v1/hr/performance/review` | Reads appraisal period, notes, subject and workflow stage. |
| `POST /api/v1/hr/performance/review` | Creates an appraisal with a retry key. |
| `PUT /api/v1/hr/performance/review/:id` | Updates the appraisal after a version and project check. |
| `POST /api/v1/hr/performance/review/:id/submit` | Submits the appraisal to the project manager and HR. |
| `GET /api/v1/hr/performance/reviews` | Lists scoped appraisal records with links to the review editor. |
| `GET /api/v1/workflow/protocol` | Reads authorised review history. |
| `POST /api/v1/workflow/tasks/:id/act` | Records an assigned reviewer’s decision. |
| `POST /api/v1/workflow/instances/:id/resubmit` | Starts another cycle after return. |
| `POST /api/v1/workflow/instances/:id/withdraw` | Withdraws a request when permitted. |

All paths retain their navigation entries and the existing ff.hr.p0701 flag, enabled in development, test and the demo company. Reads use hr.employee.view except cards (hr.worker.view) and My Team (hr.employee.team.view). The new hr.self.request, hr.training.manage and hr.performance.manage grants are assigned to HRMGR and PAY. The service checks actor, company, project and permission, audits writes and reuses the shared workflow history and events. The maker cannot approve their own submission. The demo uses payroll as maker for records that need both reviewers.

## Server tests

All 20 HR route tests passed. The 39 endpoints across prompts 042–044 were checked for permitted requests, denied users, invalid inputs and out-of-scope projects. Tests also cover both projects, personal isolation, stale versions, retries, reviewer assignment, return with a remark, a corrected resubmission, approvals, attendance, compliance and goal progress.

## Initial 360 px review and patterns

No initial page-level overflow or undersized controls were detected. The compact workdesk list is the common pattern, with record, form and settings views for individual actions.

| Page | Initial finding | Change |
|---|---|
| 55 · /training/setup | Static policy text. | Settings cards with a course form and approval history. |
| 56 · /performance | Fixed progress percentages. | Personal goal cards with targets, actuals and due dates. |
| 57 · /performance/team | Four narrow columns crowded the phone. | Approved team goals in a responsive list. |
| 58 · /performance/goals | Local target form without persistent updates. | Versioned goal editor with progress updates after approval. |
| 59 · /performance/review | Free-text employee entry and device-only notes. | Project staff picker, review notes and approval protocol. |
| 60 · /performance/reviews | Static review examples. | Searchable review list and record links. |

## Shared files changed

| File | Change |
|---|---|
| `src/shared/hrDevelopment.js` | Maps the 18 existing pages to their HR resources and document types. |
| `src/server/modules/hr/routes.js` | Dispatches all 39 new method and path pairs through the existing HR router. |
| `src/server/modules/hr/development.js` | Scopes reads, validates changes, writes audit records and projects page data. |
| `src/server/modules/hr/index.js` | Registers both tables and the HR_STAFF_DOC workflow resolver. |
| `seeds/demo/hr-development.js` | Builds project-specific fixtures through services with stable retry keys. |
| `seeds/demo/two-projects.js` | Runs the guarded fixture inside the existing demo transaction. |
| `src/client/modules/hr/HrPage.jsx` | Enables live pages through 60 and removes the obsolete matrix renderer. |
| `src/client/modules/hr/StaffPages.jsx` | Uses shared loading skeletons, retry, query, pagination and save handling. |
| `src/client/modules/hr/Development.jsx` | Renders live records, forms, approval controls and print output. |
| `src/client/modules/hr/catalog.js` | Removes the old sample rows and local forms and connects related pages. |
| `src/client/modules/hr/Directory.jsx` | Retains the shared checklist and designation view and removes the local card register. |
| `src/client/modules/hr/home/HrHomePage.jsx` | Links certificate expiry alerts to the matching record. |
| `src/client/modules/hr/home/labels.js` | Adds Telugu interface labels and validation messages. |
| `src/client/modules/hr/hr.css` | Uses shared spacing and responsive facts, wraps long values and isolates printed cards. |
| `tests/hr-routes.test.js` | Checks the service contract, denials, privacy, calculations and review cycles. |
| `tests/demo-two-projects.test.js` | Checks training attendance and certificate row counts. |
| `tests/foundation-start.test.js` | Updates the migration and audit totals. |
| `e2e/two-projects.spec.js` | Checks that signed-out users see the login link and no team records. The isolated HR test checks the signed-in roster. |
| `e2e/hr-pages.spec.js` | Exercises each group with everySize and tests printing, forms and workflow persistence. |
| `docs/erp/PERMISSION_BASELINE.json` | Registers the three write grants in the shared authorisation baseline. |
| `docs/erp/DB_CHANGES.md` | Documents the migration and rollback. |
| `docs/erp/CLS_FULLSTACK_STATUS.md` | Updates the inventory and links all three reports. |

## Verification

- The workspace migration applied. On an isolated database, two guarded demo seed passes wrote 7,218 and 0 rows including audit.
- npm run erp:migration-check passed 59 tests. Database lint checked 88 tables. The database check verified integrity, foreign keys, 39 checksums and the audit chain. The permission audit passed with 30 roles and 69 permissions.
- Lint, typecheck, production build, bundle budget and the full-stack smoke and audit walk passed. The bundler warned about dependency module directives.
- The clean `npm test` rerun passed 126 unit tests and 210 browser tests, including compact layout and shell visuals. The initial run exposed an outdated signed-out roster assertion and a login limit after extra shared-server checks. The corrected tests isolate signed-in roster checks without changing login limits.
- `npm run erp:route-check` passed 108 tests. `npx playwright test e2e/hr-pages.spec.js` passed 66 tests with screenshot capture enabled.
- The 18 screens passed normal and XL layout checks at 360, 390, 768 and 1280 px. The checks detected no horizontal overflow, clipped controls, targets under 44 px or console errors. The Telugu layouts passed at 360 px. All 90 screenshot links and dimensions were verified. `git diff --check` passed.

## Assumptions and limits

The setup page supplies approved course choices for Prompt 043. Goal progress is achieved quantity divided by a positive target, rounded to the nearest whole percent. Quantities use integer thousandths. Approved goals allow progress updates without changing the original target. Team Performance shows approved project goals. Appraisal decisions use the existing manager and HR chain.

The design ZIP was unavailable. Review followed the written requirements and compact workdesk kit. Stored names, entered data and shared shell breadcrumbs retain their existing language. Demo writes and browser tests ran on isolated databases.

## Screenshots

| Page | 360 × 740 | 390 × 844 | 768 × 1024 | 1280 × 800 | Telugu 360 |
|---|---|---|---|---|---|
| Training Set-up | [360](fresh-ui/044/55-360.png) | [390](fresh-ui/044/55-390.png) | [768](fresh-ui/044/55-768.png) | [1280](fresh-ui/044/55-1280.png) | [Telugu](fresh-ui/044/55-te.png) |
| My Performance | [360](fresh-ui/044/56-360.png) | [390](fresh-ui/044/56-390.png) | [768](fresh-ui/044/56-768.png) | [1280](fresh-ui/044/56-1280.png) | [Telugu](fresh-ui/044/56-te.png) |
| Team Performance | [360](fresh-ui/044/57-360.png) | [390](fresh-ui/044/57-390.png) | [768](fresh-ui/044/57-768.png) | [1280](fresh-ui/044/57-1280.png) | [Telugu](fresh-ui/044/57-te.png) |
| Goal Setting | [360](fresh-ui/044/58-360.png) | [390](fresh-ui/044/58-390.png) | [768](fresh-ui/044/58-768.png) | [1280](fresh-ui/044/58-1280.png) | [Telugu](fresh-ui/044/58-te.png) |
| Appraisal Review | [360](fresh-ui/044/59-360.png) | [390](fresh-ui/044/59-390.png) | [768](fresh-ui/044/59-768.png) | [1280](fresh-ui/044/59-1280.png) | [Telugu](fresh-ui/044/59-te.png) |
| Appraisal Reviews | [360](fresh-ui/044/60-360.png) | [390](fresh-ui/044/60-390.png) | [768](fresh-ui/044/60-768.png) | [1280](fresh-ui/044/60-1280.png) | [Telugu](fresh-ui/044/60-te.png) |

Visual approval: approved by the owner
