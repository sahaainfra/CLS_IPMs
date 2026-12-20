# CLS Infra ERP · Staff and HR · 045 · Pages 61–66

## Database and service

- `hr_personnel_entries` holds feedback, KPI cycles, claims, travel and advances. It links staff by company and project, stores money in integer paise and tracks the creator, request key, version and soft deletion.
- The HR_EXPENSE resolver uses the existing versioned STANDARD_PROJECT definition. The project manager, Finance and project director review in order. The Director also reviews amounts of ₹50 crore or more.
- `migrations/20261220000000_hr_feedback_expenses.up.sql` creates the table, indexes, and constraints on first use.
- `migrations/20261220000000_hr_feedback_expenses.down.sql` removes the table. Export records before rollback. Existing workflow history remains.

The existing navigation entries and flag `ff.hr.p0701` cover all six pages in development, test and the CLS demo. Reads require hr.employee.view within project scope. Feedback is limited to its author and the employee concerned. Personal lists require the signed-in creator and employee link. Performance writes require hr.performance.manage. HR managers and payroll can file expenses with hr.expense.create. The assigned reviewers need hr.expense.review. Writes use the shared audit chain and creates support idempotent retries.

## HTTP routes

Each GET supports an optional `id` query for detail.

- `GET /api/v1/hr/performance/feedback` lists accessible meetings and project employee options for authors.
- `POST /api/v1/hr/performance/feedback` records a meeting.
- `PUT /api/v1/hr/performance/feedback/:id` edits the author's notes.
- `GET /api/v1/hr/performance/kpis` lists project measures and cycles.
- `POST /api/v1/hr/performance/kpis` creates a KPI.
- `PUT /api/v1/hr/performance/kpis/:id` revises a measure or cycle.
- `GET /api/v1/hr/expenses` combines the employee's three request types.
- `GET /api/v1/hr/expenses/claim` lists claims.
- `POST /api/v1/hr/expenses/claim` creates a numbered draft.
- `PUT /api/v1/hr/expenses/claim/:id` edits a claim.
- `POST /api/v1/hr/expenses/claim/:id/submit` starts claim review.
- `GET /api/v1/hr/expenses/travel` lists travel requests.
- `POST /api/v1/hr/expenses/travel` creates a dated trip.
- `PUT /api/v1/hr/expenses/travel/:id` updates a trip.
- `POST /api/v1/hr/expenses/travel/:id/submit` starts travel review.
- `GET /api/v1/hr/expenses/advance` lists advances.
- `POST /api/v1/hr/expenses/advance` requests funds for a stated purpose.
- `PUT /api/v1/hr/expenses/advance/:id` edits an advance.
- `POST /api/v1/hr/expenses/advance/:id/submit` starts advance review.

Existing workflow calls remain shared.

- `GET /api/v1/workflow/protocol` supplies the record details and approval history.
- `POST /api/v1/workflow/tasks/:id/act` records a reviewer decision.
- `POST /api/v1/workflow/instances/:id/resubmit` restarts review after a return.
- `POST /api/v1/workflow/instances/:id/withdraw` withdraws a pending request.

## Server tests

All 27 tests across hr-routes and demo-two-projects passed. Coverage includes HTTP 200 with records and HTTP 403 for missing permissions on all 19 new endpoints, employee privacy, project boundaries, invalid amounts, dates and cycles, duplicate creates, stale edits and submission locks. The extended protocol test also passed with self-approval and unauthorized actions denied, withdrawal, return with a comment, resubmission and the three required reviewers and the extra Director decision at exactly ₹50 crore. The full-stack smoke walk verified the audit chain.

## Phone review and page patterns

At 360 px the previous screens had no horizontal overflow or undersized buttons in the initial check. The problems were in the fields, lists and actions available on the phone.

| Page | Previous screen | Pattern and change |
|---|---|---|
| 61 Feedback & One-to-One | Free-text team member and single-line notes | Form with project staff selector, multiline notes and recent meetings |
| 62 KPI Library & Cycles | Fixed measures with no editor | Settings with editable measures and monthly, quarterly or annual cycles |
| 63 My Claims & Advances | Two examples without history | List with links to records, status, approval history and new requests |
| 64 New Expense Claim | Device draft only, save below the fold | Form with amount in rupees, description, saved draft and review action |
| 65 Travel Request | Local dates and destination without a review path | Form with date range validation, purpose and trip history |
| 66 Advance Request | Local draft without a tracked number | Form with amount, required date and numbered requests |

The screens use shared Workdesk components, one column on phones and two form columns on desktop. Status labels have words and amounts use Indian grouping. The shared shell, name, camera and five phone buttons remain in place.

## Changed files

- `src/shared/hrEntries.js` shares paths, request types and review cycles.
- `src/server/modules/hr/entries.js` handles scoped reads, validation, audit, record numbering and workflow submission.
- `src/server/modules/hr/routes.js` registers the handlers.
- `src/server/modules/hr/index.js` resolves expense details for authorized workflow participants.
- `docs/erp/PERMISSION_BASELINE.json` grants expense creation and review separately.
- `seeds/demo/numbering.js` adds the EXP series.
- `seeds/demo/hr-entries.js` creates one meeting, one KPI and two each of claims, travel and advances per project through the service.
- `seeds/demo/two-projects.js` runs the demo fixture for LVR-A and NH44-B under the demo guard.
- `src/client/modules/hr/HrPage.jsx` connects the six pages to live data.
- `src/client/modules/hr/StaffPages.jsx` loads server resources and renders the new views.
- `src/client/modules/hr/Entries.jsx` provides forms, lists, record detail and approval actions.
- `src/client/modules/hr/catalog.js` retires the old sample definitions.
- `src/client/modules/hr/home/labels.js` adds Telugu labels.
- `src/client/modules/hr/hr.css` sizes inputs, wraps record text and reserves room for status badges.
- `src/client/platform/workdesk/ApprovalProtocol.jsx` displays expense details for reviewers.
- `tests/hr-routes.test.js` exercises real HTTP access and writes.
- `tests/demo-two-projects.test.js` verifies numbering and repeat seeding.
- `tests/foundation-start.test.js` updates migration and audit expectations.
- `e2e/hr-pages.spec.js` checks all six lists, record views and editors, then saves, reloads and submits a ₹1,23,456.78 claim.
- `docs/erp/DB_CHANGES.md` records the migration and rollback.
- `docs/erp/CLS_FULLSTACK_STATUS.md` updates coverage and counts.

## Verification

- `npm run migrate` applied 40 migrations on fresh SQLite. The database check verified integrity, foreign keys, migration checksums and the audit chain.
- `npm run seed:demo` with ERP_DEMO_SEED=true wrote 7,377 changes including audit, then zero on replay. The new table contains eight rows per project.
- `npm run erp:migration-check` passed 59 tests.
- `npm run erp:db-lint` checked 89 tables.
- `npm run erp:permission-audit` checked 30 roles, 71 permissions and 42 number series.
- Lint, typecheck, production build and bundle budget passed.
- `npx playwright test e2e/hr-pages.spec.js` passed 72 tests. The complete application run covered them again with the final workflow.
- `npm test` passed 127 unit tests and 216 Chromium tests, including compact layout and shell coverage.
- `npm run erp:route-check` passed 111 tests.

All six pages were checked at 360, 390, 768 and 1280 px with normal and XL text, 44 px touch targets, overflow and browser error checks. On reviewing the phone screenshots I adjusted the spacing so the Recorded badge stays on one line. During the workflow change an isolated desktop rerun loaded the previous definition and timed out. A fresh desktop run and the full browser suite passed with the shared definition.

## Scope

Earlier drafts saved only in the browser were left on the device. The new screens use server data and do not import those drafts. Approval records a decision. It does not transfer funds. Testing used seeded SQLite and Chromium at simulated widths. Physical devices and a deployed production database were outside this run.

## Screenshots

- [Page 61 at 360 px](fresh-ui/045/61-360.png)
- [Page 61 at 390 px](fresh-ui/045/61-390.png)
- [Page 61 at 768 px](fresh-ui/045/61-768.png)
- [Page 61 at 1280 px](fresh-ui/045/61-1280.png)
- [Page 62 at 360 px](fresh-ui/045/62-360.png)
- [Page 62 at 390 px](fresh-ui/045/62-390.png)
- [Page 62 at 768 px](fresh-ui/045/62-768.png)
- [Page 62 at 1280 px](fresh-ui/045/62-1280.png)
- [Page 63 at 360 px](fresh-ui/045/63-360.png)
- [Page 63 at 390 px](fresh-ui/045/63-390.png)
- [Page 63 at 768 px](fresh-ui/045/63-768.png)
- [Page 63 at 1280 px](fresh-ui/045/63-1280.png)
- [Page 64 at 360 px](fresh-ui/045/64-360.png)
- [Page 64 at 390 px](fresh-ui/045/64-390.png)
- [Page 64 at 768 px](fresh-ui/045/64-768.png)
- [Page 64 at 1280 px](fresh-ui/045/64-1280.png)
- [Page 65 at 360 px](fresh-ui/045/65-360.png)
- [Page 65 at 390 px](fresh-ui/045/65-390.png)
- [Page 65 at 768 px](fresh-ui/045/65-768.png)
- [Page 65 at 1280 px](fresh-ui/045/65-1280.png)
- [Page 66 at 360 px](fresh-ui/045/66-360.png)
- [Page 66 at 390 px](fresh-ui/045/66-390.png)
- [Page 66 at 768 px](fresh-ui/045/66-768.png)
- [Page 66 at 1280 px](fresh-ui/045/66-1280.png)

Visual approval: pending with the owner
