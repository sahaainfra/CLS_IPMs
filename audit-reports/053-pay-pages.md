# 053 · Payroll pages 1–6

## Server and database

- `pay_documents` stores company and project, PAY number, effective date, version, state, validated details, integer paise and optional source. New table with indexes for scope and a unique active posting per source.
- `20261220051100_pay_pages_53.up.sql` adds the documents table, PAY_REVIEW and six entries in ui_navigation_entries.
- `20261220051100_pay_pages_53.down.sql` reverses these changes.
- Existing ff.pay.p0801, pay.payroll.view and pay.payroll.create gate the pages and service. Review uses the shared workflow, HR Manager and Director with maker exclusion. Writes use audit and replay protection.

- `GET /api/v1/pay/pages/components` lists Pay Components & Salary Structures.
- `GET /api/v1/pay/pages/components/:id` reads one scoped record.
- `POST /api/v1/pay/pages/components` creates a numbered draft.
- `PUT /api/v1/pay/pages/components/:id` updates a versioned draft.
- `POST /api/v1/pay/pages/components/:id/submit` opens a review.
- `GET /api/v1/pay/pages/assignments` lists Employee Pay Assignments & Revisions.
- `GET /api/v1/pay/pages/assignments/:id` reads one scoped record.
- `POST /api/v1/pay/pages/assignments` creates a numbered draft.
- `PUT /api/v1/pay/pages/assignments/:id` updates a versioned draft.
- `POST /api/v1/pay/pages/assignments/:id/submit` opens a review.
- `GET /api/v1/pay/pages/statutory` lists Statutory Parameters.
- `GET /api/v1/pay/pages/statutory/:id` reads one scoped record.
- `POST /api/v1/pay/pages/statutory` creates a numbered draft.
- `PUT /api/v1/pay/pages/statutory/:id` updates a versioned draft.
- `POST /api/v1/pay/pages/statutory/:id/submit` opens a review.
- `GET /api/v1/pay/pages/calendar` lists Payroll Calendar.
- `GET /api/v1/pay/pages/calendar/:id` reads one scoped record.
- `POST /api/v1/pay/pages/calendar` creates a numbered draft.
- `PUT /api/v1/pay/pages/calendar/:id` updates a versioned draft.
- `POST /api/v1/pay/pages/calendar/:id/submit` opens a review.
- `GET /api/v1/pay/pages/runs` lists Payroll Run.
- `GET /api/v1/pay/pages/runs/:id` reads one scoped record.
- `POST /api/v1/pay/pages/runs` creates a numbered draft.
- `PUT /api/v1/pay/pages/runs/:id` updates a versioned draft.
- `POST /api/v1/pay/pages/runs/:id/submit` opens a review.
- `GET /api/v1/pay/pages/register` lists Payroll Register & Variance.
- `GET /api/v1/pay/pages/register/:id` reads one scoped record.
- `POST /api/v1/workflow/tasks/:id/act` handles the review and final approval.

The server tests cover authorized reads and writes, denied calls, invalid input, project access, retries and stale versions. Salary approval emits `pay.run.approved` and queues net pay once. HR must supply dated statutory figures for review. No tax rates are seeded.

## Files and layout

- `src/shared/payPages.js` Defines field types and Indian number formatting.
- `src/server/modules/pay/documents.js` Validates records and handles workflow and Accounts events.
- `seeds/demo/pay-pages.js` Creates demo drafts through the service for both projects.
- `src/client/modules/pay/Pages.jsx` Renders records, forms, sign-off exports and loading, empty and retry states.
- `src/client/modules/pay/labels.js` Adds Telugu labels.
- `tests/pay-routes.test.js` Exercises API permissions and approvals.
- `tests/foundation-start.test.js` Checks migrations and seeded audit totals.
- `docs/erp/DB_CHANGES.md` Records rollback requirements.
- `src/server/modules/pay/routes.js` Registers collection, record and mutation handlers.
- `src/server/modules/pay/index.js` Mounts pages and connects resolvers.
- `src/server/modules/core/reports.js` Checks pay report access.
- `src/server/platform/workflow/chains.js` Defines PAY_REVIEW.
- `scripts/permission-audit.mjs` Checks the route list.
- `seeds/demo/index.js` Invokes demo provisioning.
- `src/client/modules/pay/index.js` Registers client paths.
- `src/client/modules/pay/pay.css` Keeps the inline record compact.
- `src/client/platform/shell/AppShell.jsx` Loads the page component.
- `src/client/modules/updates/Review.jsx` Shows payroll evidence.
- `e2e/pay-pages.spec.js` Checks every registered page at four widths.

All six routes were absent before implementation. At 360 px the list pattern puts the selected record immediately below its row and opens a form for editable drafts. At desktop size details sit alongside the list. The register reads its source runs directly.

- `/payroll/components` · Pay Components & Salary Structures · List, record and form.
- `/payroll/assignments` · Employee Pay Assignments & Revisions · List, record and form.
- `/payroll/statutory` · Statutory Parameters · List, record and form.
- `/payroll/calendar` · Payroll Calendar · List, record and form.
- `/payroll/runs` · Payroll Run · List, record and form.
- `/payroll/register` · Payroll Register & Variance · Read-only list and record.

## Checks

The shared pay-pages browser test covers both projects, 360, 390, 768 and 1280 px, XL text, overflow, console errors and touch targets. Reference PNGs were unavailable.

## Combined checks

- All 58 migrations applied. The second demo seed wrote zero rows. Database integrity, foreign keys, migration checksums and audit chains passed.
- Schema lint checked 138 tables. Permission audit matched 415 method and path pairs across 32 roles and 90 permissions.
- The 59 migration checks and 166 unit and integration tests passed. The migration tests are part of the full unit suite.
- ESLint, TypeScript, the production build and the JavaScript bundle budget passed.
- All 261 browser checks passed including reruns. The first pass had 258 successes. The mobile OTP check was isolated from shared cooldown state, the standalone Payroll link was fixed, and the HR navigation check was rerun after a page reload interrupted it.

## Screenshots

![Pay Components & Salary Structures at 360 px](fresh-ui/053/components-360.png)

![Pay Components & Salary Structures at 1280 px](fresh-ui/053/components-1280.png)

![Employee Pay Assignments & Revisions at 360 px](fresh-ui/053/assignments-360.png)

![Employee Pay Assignments & Revisions at 1280 px](fresh-ui/053/assignments-1280.png)

![Statutory Parameters at 360 px](fresh-ui/053/statutory-360.png)

![Statutory Parameters at 1280 px](fresh-ui/053/statutory-1280.png)

![Payroll Calendar at 360 px](fresh-ui/053/calendar-360.png)

![Payroll Calendar at 1280 px](fresh-ui/053/calendar-1280.png)

![Payroll Run at 360 px](fresh-ui/053/runs-360.png)

![Payroll Run at 1280 px](fresh-ui/053/runs-1280.png)

![Payroll Register & Variance at 360 px](fresh-ui/053/register-360.png)

![Payroll Register & Variance at 1280 px](fresh-ui/053/register-1280.png)

Visual approval: pending with the owner
