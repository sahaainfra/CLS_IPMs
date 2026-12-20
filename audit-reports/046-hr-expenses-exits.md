# CLS Infra ERP · 046 · Expenses and exits · Pages 67–72

## Database and services

- `migrations/20261220010000_hr_cases.up.sql` adds one shared case table for both prompts, indexes and scoped permissions on 11 existing navigation entries.
- `hr_cases` stores the company and project, kind, staff code, title, details, event date, response, state, request key, original create input, version, audit timestamps and actors, and soft deletion.
- `ui_navigation_entries` keeps the existing routes and ff.hr.p0701 flag, enabled for development, tests and the CLS Infra demo.
- `hr_personnel_entries` supplies existing requests and money in paise. Shared workflow instances provide approval status.
- `migrations/20261220010000_hr_cases.down.sql` restores affected navigation permissions and removes the case table. Export the records before rollback. Existing workflow and audit history remain.

Both prompts use the same service boundary. New permissions cover expense analysis, HR case management and exit review. Personal requests require hr.self.request and an employee link for writes. Creates use idempotency keys. The server checks project access and versions, audits writes and uses existing workflow events for approvals.

## Routes

List endpoints return paged data. Record details use the id query parameter. Analysis returns grouped totals.

- `GET /api/v1/hr/expenses/approvals` List workflow requests and reviewer details within project scope.
- `GET /api/v1/hr/expenses/analysis` Aggregate submitted claims by category and status in integer paise.
- `GET /api/v1/hr/expenses/policies` Read dated project policies and editing rights.
- `POST /api/v1/hr/expenses/policies` Add a policy.
- `PUT /api/v1/hr/expenses/policies/:id` Revise a policy with a version check.
- `GET /api/v1/hr/exit/resign` Read the employee's resignation drafts and history.
- `POST /api/v1/hr/exit/resign` Save a resignation draft for the linked employee.
- `PUT /api/v1/hr/exit/resign/:id` Update a draft or returned resignation.
- `POST /api/v1/hr/exit/resign/:id/submit` Start standard review.
- `GET /api/v1/hr/exit/separations` List submitted exits for HR.
- `GET /api/v1/hr/exit/separation` Select a separation and see its current status.

Shared approval endpoints remain in use.

- `GET /api/v1/workflow/protocol` reads the authorized document, decisions and history.
- `POST /api/v1/workflow/tasks/:id/act` records a reviewer decision.
- `POST /api/v1/workflow/instances/:id/resubmit` starts a new review cycle after a return.
- `POST /api/v1/workflow/instances/:id/withdraw` withdraws a pending submission.

## Server tests

All 22 HR route tests passed. Across the two prompts, tests exercised all 26 new method and path combinations with successful and forbidden requests. Tests also covered invalid fields, wrong projects, version conflicts, create retries, private drafts, the ban on resolving one's own grievance, premature clearance, handover, employee replies and audit integrity. A resignation was returned, edited, resubmitted, approved by three reviewers and cleared.

## Phone review

The original 360 px screens fit the viewport and passed the initial control size check. They displayed static data or local drafts. The shared Workdesk layout, text branding and five-button navigation remain unchanged.

- **67 · Claim Approvals.** Static steps with no reviewer action. List with a claim record and live approval history.
- **68 · Expense Analysis.** Fixed December totals. Board of counts and rupees grouped by project, type and workflow status.
- **69 · Expense Policies.** Read-only examples. Settings with a dated rule editor for HR.
- **70 · Resignation.** Device-only draft and a short reason field. Form with a staff link, last day, multiline reason and review history.
- **71 · Separations.** Sample people and statuses. List of submitted exits linked to their records.
- **72 · Separation.** Sample selector and fixed approval steps. Record with a project selector, last working day, reason, decisions and clearance state.

## Files across the two prompts

- `src/shared/hrCases.js` defines page paths, permissions and case actions.
- `src/server/modules/hr/cases.js` implements scoped reads, SQL aggregation, draft writes and case transitions.
- `src/server/modules/hr/routes.js` registers the routes.
- `src/server/modules/hr/index.js` adds HR_EXIT visibility and workflow details.
- `docs/erp/PERMISSION_BASELINE.json` assigns hr.expense.analyse, hr.cases.manage and hr.exit.review.
- `seeds/demo/hr-cases.js` creates a policy, an approved exit, two open grievances and an issued notice per project. It submits one existing claim per project.
- `seeds/demo/two-projects.js` runs the guarded fixture for LVR-A and NH44-B.
- `src/client/modules/hr/HrPage.jsx` removes the remaining sample register and device-only HR case forms.
- `src/client/modules/hr/StaffPages.jsx` connects the pages to shared fetch, retry, skeleton and pagination controls.
- `src/client/modules/hr/Cases.jsx` renders live lists, records, actions and approvals.
- `src/client/modules/hr/Entries.jsx` extends the shared form, status and Indian number formatting.
- `src/client/modules/hr/catalog.js` retires sample data and connects related pages.
- `src/client/modules/hr/index.js` mirrors the navigation permissions.
- `src/client/modules/hr/hr.css` allows multiline notes and responsive record selection.
- `src/client/modules/hr/home/labels.js` adds Telugu translations.
- `src/client/platform/workdesk/ApprovalProtocol.jsx` shows exit details to authorized reviewers.
- `tests/hr-routes.test.js` exercises server workflows and reuses test login sessions.
- `tests/foundation-start.test.js` verifies migration and seed audit totals.
- `tests/foundation-home.test.js` verifies the pending expense in Needs You.
- `e2e/hr-pages.spec.js` covers all widths and a two-user grievance resolution after reload.
- `docs/erp/DB_CHANGES.md` records migration and rollback details.
- `docs/erp/CLS_FULLSTACK_STATUS.md` updates route, schema and coverage totals.

## Checks

- `npm run migrate` applied 41 migrations to fresh SQLite. Integrity, foreign keys, migration checksums and the company audit chain passed.
- `npm run seed:demo` with ERP_DEMO_SEED=true wrote 7,499 changes including audits, then zero on replay.
- `npm run erp:migration-check` passed 59 tests including rollback and reapplication.
- `npm run erp:db-lint` checked 90 tables.
- `npm run erp:permission-audit` checked 30 roles, 74 permissions and 42 number series.
- Lint, typecheck, production build, bundle budget and the full-stack smoke walk passed.
- All nine focused browser tests passed. They checked 360, 390, 768 and 1280 px, XL text, horizontal overflow, 44 px controls and browser errors.
- `npm test` passed 128 unit tests and 225 Chromium tests.
- `npm run erp:route-check` passed 117 tests.
- `npx playwright test e2e/hr-pages.spec.js` passed 81 tests. These dedicated runs repeat checks included in the application suite.

## Scope and decisions

Claim reviewers use hr.expense.review. Analysis requires hr.expense.analyse. HR managers can edit policy text. The policy text describes rules and does not automatically reject claims. Expense Analysis is an on-screen summary. No new download or payment service was requested.

For resignations, the existing STANDARD_PROJECT workflow routes a zero-value document to the project manager, Finance and the project director. Reviewers can return it with a comment. Resubmission starts a new cycle. Approval makes a handover available. It does not disable an account or run payroll.

The tests used a local SQLite database and Chromium viewports. Physical devices and a production database were outside this run. Older browser-only drafts remain on the device without automatic import.

## Screenshots

- Claim Approvals · [360 px](fresh-ui/046/67-360.png) · [390 px](fresh-ui/046/67-390.png) · [768 px](fresh-ui/046/67-768.png) · [1280 px](fresh-ui/046/67-1280.png)
- Expense Analysis · [360 px](fresh-ui/046/68-360.png) · [390 px](fresh-ui/046/68-390.png) · [768 px](fresh-ui/046/68-768.png) · [1280 px](fresh-ui/046/68-1280.png)
- Expense Policies · [360 px](fresh-ui/046/69-360.png) · [390 px](fresh-ui/046/69-390.png) · [768 px](fresh-ui/046/69-768.png) · [1280 px](fresh-ui/046/69-1280.png)
- Resignation · [360 px](fresh-ui/046/70-360.png) · [390 px](fresh-ui/046/70-390.png) · [768 px](fresh-ui/046/70-768.png) · [1280 px](fresh-ui/046/70-1280.png)
- Separations · [360 px](fresh-ui/046/71-360.png) · [390 px](fresh-ui/046/71-390.png) · [768 px](fresh-ui/046/71-768.png) · [1280 px](fresh-ui/046/71-1280.png)
- Separation · [360 px](fresh-ui/046/72-360.png) · [390 px](fresh-ui/046/72-390.png) · [768 px](fresh-ui/046/72-768.png) · [1280 px](fresh-ui/046/72-1280.png)

Visual approval: pending with the owner
