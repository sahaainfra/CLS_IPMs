# CLS Infra ERP · 047 · Clearance, grievances and discipline · Pages 73–78

## Database and services

- `migrations/20261220010000_hr_cases.up.sql` adds one shared case table for both prompts, indexes and scoped permissions on 11 existing navigation entries.
- `hr_cases` stores the company and project, kind, staff code, title, details, event date, response, state, request key, original create input, version, audit timestamps and actors, and soft deletion.
- `ui_navigation_entries` keeps the existing routes and ff.hr.p0701 flag, enabled for development, tests and the CLS Infra demo.
- `hr_personnel_entries` supplies existing requests and money in paise. Shared workflow instances provide approval status.
- `migrations/20261220010000_hr_cases.down.sql` restores affected navigation permissions and removes the case table. Export the records before rollback. Existing workflow and audit history remain.

Both prompts use the same service boundary. New permissions cover expense analysis, HR case management and exit review. Personal requests require hr.self.request and an employee link for writes. Creates use idempotency keys. The server checks project access and versions, audits writes and uses existing workflow events for approvals.

## Routes

List endpoints return paged data. Record details use the id query parameter. Analysis returns grouped totals.

- `GET /api/v1/hr/exit/clearances` Read handovers for the linked employee's approved exits.
- `POST /api/v1/hr/exit/clearances/:id/complete` Confirm handover with a required note.
- `GET /api/v1/hr/grievances` List the user's complaints and submitted cases visible to HR.
- `GET /api/v1/hr/grievances/new` Load the employee's own drafts and submissions.
- `POST /api/v1/hr/grievances/new` Save a private grievance draft.
- `PUT /api/v1/hr/grievances/new/:id` Edit an owned draft.
- `POST /api/v1/hr/grievances/new/:id/submit` Open a grievance for HR.
- `GET /api/v1/hr/grievances/grievance` Read an accessible grievance and its resolution.
- `POST /api/v1/hr/grievances/grievance/:id/resolve` Resolve an open grievance with a written decision.
- `GET /api/v1/hr/disciplinary` List HR notices and staff options for each project.
- `POST /api/v1/hr/disciplinary` Draft a notice for an employee.
- `PUT /api/v1/hr/disciplinary/:id` Revise a draft.
- `POST /api/v1/hr/disciplinary/:id/issue` Issue the notice to that employee.
- `GET /api/v1/hr/disciplinary/mine` Read issued notices and responses linked to the employee.
- `POST /api/v1/hr/disciplinary/mine/:id/respond` Save a response to an issued notice.

Shared approval endpoints remain in use.

- `GET /api/v1/workflow/protocol` reads the authorized document, decisions and history.
- `POST /api/v1/workflow/tasks/:id/act` records a reviewer decision.
- `POST /api/v1/workflow/instances/:id/resubmit` starts a new review cycle after a return.
- `POST /api/v1/workflow/instances/:id/withdraw` withdraws a pending submission.

## Server tests

All 22 HR route tests passed. Across the two prompts, tests exercised all 26 new method and path combinations with successful and forbidden requests. Tests also covered invalid fields, wrong projects, version conflicts, create retries, private drafts, the ban on resolving one's own grievance, premature clearance, handover, employee replies and audit integrity. A resignation was returned, edited, resubmitted, approved by three reviewers and cleared.

## Phone review

The original 360 px screens fit the viewport and passed the initial control size check. They displayed static data or local drafts. The shared Workdesk layout, text branding and five-button navigation remain unchanged.

- **73 · My Clearance Items.** Sample tasks for unrelated people. Personal list with a handover confirmation after exit approval.
- **74 · Grievances.** Two shared examples. Private list with HR access to submitted complaints.
- **75 · Raise Grievance.** Device-only draft with single-line details. Form with project, subject, incident date, notes, draft and submission.
- **76 · Grievance.** Static owner and status. Record selector with a resolution note and status.
- **77 · Disciplinary Cases.** Uneditable sample notices. HR list and notice editor with staff selected from the project.
- **78 · My Disciplinary Cases.** Fixed cases without an employee reply. Personal list with an issued notice and saved response.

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

Clearance is one handover confirmation per approved exit. The employee records returned property in a note. Separate departmental checklists were not specified. Grievance drafts stay private until submitted. Only an HR manager other than the author can resolve a grievance. Disciplinary drafts are visible to HR. The employee can respond after issue. These are direct case actions with an audit trail. They do not send sensitive case text through the financial approval chain.

For owner review, should handovers require separate sign-offs by asset owners, and which independent HR role should handle a grievance raised by the only HR manager? The demo includes a single HR manager. That manager's own grievances remain open until another authorized manager is available.

The tests used a local SQLite database and Chromium viewports. Physical devices and a production database were outside this run. Older browser-only drafts remain on the device without automatic import.

## Screenshots

- My Clearance Items · [360 px](fresh-ui/047/73-360.png) · [390 px](fresh-ui/047/73-390.png) · [768 px](fresh-ui/047/73-768.png) · [1280 px](fresh-ui/047/73-1280.png)
- Grievances · [360 px](fresh-ui/047/74-360.png) · [390 px](fresh-ui/047/74-390.png) · [768 px](fresh-ui/047/74-768.png) · [1280 px](fresh-ui/047/74-1280.png)
- Raise Grievance · [360 px](fresh-ui/047/75-360.png) · [390 px](fresh-ui/047/75-390.png) · [768 px](fresh-ui/047/75-768.png) · [1280 px](fresh-ui/047/75-1280.png)
- Grievance · [360 px](fresh-ui/047/76-360.png) · [390 px](fresh-ui/047/76-390.png) · [768 px](fresh-ui/047/76-768.png) · [1280 px](fresh-ui/047/76-1280.png)
- Disciplinary Cases · [360 px](fresh-ui/047/77-360.png) · [390 px](fresh-ui/047/77-390.png) · [768 px](fresh-ui/047/77-768.png) · [1280 px](fresh-ui/047/77-1280.png)
- My Disciplinary Cases · [360 px](fresh-ui/047/78-360.png) · [390 px](fresh-ui/047/78-390.png) · [768 px](fresh-ui/047/78-768.png) · [1280 px](fresh-ui/047/78-1280.png)

Visual approval: pending with the owner
