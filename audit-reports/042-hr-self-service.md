# 042 · Self-service and labour cards · Pages 43–48

## Database and API

These three consecutive prompts share one migration and one set of checks. The migration is applied once.

| Object | Change |
|---|---|
| `migrations/20261219230000_hr_development.up.sql` | Adds document and attendance storage with project and person keys, checks, indexes and versions. |
| `migrations/20261219230000_hr_development.down.sql` | Drops attendance first and then documents. Export both before rollback. Existing personnel, licence and workflow history survive. |
| `hr_staff_documents` | Stores employee requests, course definitions, session dates and venues, goals and appraisals. Creation keys are unique per company and actor. |
| `hr_training_attendance` | Records a single booking or attendance outcome and skill level per session and staff member. |
| `hr_people` | Supplies the roster and card names. |
| `hr_punch_profiles` | Resolves each signed-in person by project. |
| `hr_attendance` | Supplies dated attendance marks. |
| `hr_punches` | Supplies entry and exit times. |
| `hr_requests` | Supplies approved corrections and leave. |
| `GET /api/v1/hr/labour/cards` | Loads project workers and company name for the current print page. |
| `GET /api/v1/hr/my-hr` | Combines only the signed-in person’s profile and letter requests. |
| `GET /api/v1/hr/my-hr/attendance` | Returns personal marks and entry and exit times with approved corrections and leave. |
| `GET /api/v1/hr/my-hr/profile` | Reads linked profiles, requested values, reasons and workflow state. |
| `POST /api/v1/hr/my-hr/profile` | Creates a profile change request with a retry key. |
| `PUT /api/v1/hr/my-hr/profile/:id` | Updates the profile change request after a version and project check. |
| `POST /api/v1/hr/my-hr/profile/:id/submit` | Submits the profile change request to the project manager and HR. |
| `GET /api/v1/hr/my-hr/letters` | Reads the employee’s letter types, purposes, due dates and review states. |
| `POST /api/v1/hr/my-hr/letters` | Creates a letter request with a retry key. |
| `PUT /api/v1/hr/my-hr/letters/:id` | Updates the letter request after a version and project check. |
| `POST /api/v1/hr/my-hr/letters/:id/submit` | Submits the letter request to the project manager and HR. |
| `GET /api/v1/hr/my-team` | Returns project staff, latest attendance and the reviewer’s assigned documents. |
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
| 43 · /labour/cards | Local roster and a print button far below the cards. | List of printable cards with the print action first. |
| 44 · /my-hr | Two generic request summaries. | Personal list with document links and status words. |
| 45 · /my-hr/attendance | Fixed dates and times. | Daily records show missing times explicitly. |
| 46 · /my-hr/profile | Device-only form with no review trail. | Create or edit a request and open its review history. |
| 47 · /my-hr/letters | Local draft could not be submitted. | Dated request form and review record. |
| 48 · /my-team | Two sample people with no actionable requests. | Staff list and pending decisions through ApprovalProtocol. |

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

Personal identity comes from the existing employee link in each project. My Team uses project staff because the roster has no direct reporting-line field. It shows pending documents only to the assigned reviewer. The print action covers the current filtered page of up to eight cards. An A4 PDF check confirmed eight NH44-B cards on one page. An isolated three-account browser run confirmed a profile request passed through manager and HR approval and appeared as Approved to its maker. Approval records the request decision. Applying arbitrary profile fields and issuing a signed letter remain HR tasks.

The design ZIP was unavailable. Review followed the written requirements and compact workdesk kit. Stored names, entered data and shared shell breadcrumbs retain their existing language. Demo writes and browser tests ran on isolated databases.

## Screenshots

| Page | 360 × 740 | 390 × 844 | 768 × 1024 | 1280 × 800 | Telugu 360 |
|---|---|---|---|---|---|
| Print Labour ID Cards | [360](fresh-ui/042/43-360.png) | [390](fresh-ui/042/43-390.png) | [768](fresh-ui/042/43-768.png) | [1280](fresh-ui/042/43-1280.png) | [Telugu](fresh-ui/042/43-te.png) |
| My HR | [360](fresh-ui/042/44-360.png) | [390](fresh-ui/042/44-390.png) | [768](fresh-ui/042/44-768.png) | [1280](fresh-ui/042/44-1280.png) | [Telugu](fresh-ui/042/44-te.png) |
| My Attendance | [360](fresh-ui/042/45-360.png) | [390](fresh-ui/042/45-390.png) | [768](fresh-ui/042/45-768.png) | [1280](fresh-ui/042/45-1280.png) | [Telugu](fresh-ui/042/45-te.png) |
| Profile Change Request | [360](fresh-ui/042/46-360.png) | [390](fresh-ui/042/46-390.png) | [768](fresh-ui/042/46-768.png) | [1280](fresh-ui/042/46-1280.png) | [Telugu](fresh-ui/042/46-te.png) |
| Letter Request | [360](fresh-ui/042/47-360.png) | [390](fresh-ui/042/47-390.png) | [768](fresh-ui/042/47-768.png) | [1280](fresh-ui/042/47-1280.png) | [Telugu](fresh-ui/042/47-te.png) |
| My Team | [360](fresh-ui/042/48-360.png) | [390](fresh-ui/042/48-390.png) | [768](fresh-ui/042/48-768.png) | [1280](fresh-ui/042/48-1280.png) | [Telugu](fresh-ui/042/48-te.png) |

Visual approval: approved by the owner
