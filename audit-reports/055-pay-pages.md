# 055 · Payroll pages 13–15

## Server and database

- `pay_documents` stores company and project, PAY number, effective date, version, state, validated details, integer paise and optional source. Reused without adding a parallel wage ledger.
- `20261220051300_pay_pages_55.up.sql` adds three entries in ui_navigation_entries.
- `20261220051300_pay_pages_55.down.sql` reverses these changes.
- Existing ff.pay.p0801, pay.payroll.view and pay.payroll.create gate the pages and service. Review uses the shared workflow, HR Manager and Director with maker exclusion. Writes use audit and replay protection.

- `GET /api/v1/pay/pages/fnf` lists Full & Final Settlement.
- `GET /api/v1/pay/pages/fnf/:id` reads one scoped record.
- `POST /api/v1/pay/pages/fnf` creates a numbered draft.
- `PUT /api/v1/pay/pages/fnf/:id` updates a versioned draft.
- `POST /api/v1/pay/pages/fnf/:id/submit` opens a review.
- `GET /api/v1/pay/my-payslips` lists My Payslips.
- `GET /api/v1/pay/my-payslips/:id` reads one scoped record.
- `GET /api/v1/pay/pages/declarations` lists Tax Declarations.
- `GET /api/v1/pay/pages/declarations/:id` reads one scoped record.
- `POST /api/v1/pay/pages/declarations` creates a numbered draft.
- `PUT /api/v1/pay/pages/declarations/:id` updates a versioned draft.
- `POST /api/v1/pay/pages/declarations/:id/submit` opens a review.
- `POST /api/v1/workflow/tasks/:id/act` handles the review and final approval.

The server tests cover authorized reads and writes, denied calls, invalid input, project access, retries and stale versions. Net settlement enters Accounts through `pay.settlement.approved` on approval. Tax declarations use the financial year of the effective date. A second employee and an unlinked user were denied access to private payslip data. No bank transaction, government submission or certified tax form is issued.

## Files and layout

- `src/server/modules/pay/slips.js` restricts approved runs to HR-linked employees.
- `src/server/modules/pay/routes.js` registers personal reads under ui.home.view.
- `src/server/modules/ui/navigation.js` restricts the menu to linked employees.
- `src/client/modules/pay/index.js` registers My Payslips.
- `src/client/modules/pay/Slips.jsx` displays gross, deductions and net pay.
- `src/client/modules/pay/pay.css` sizes payslip cards.
- `src/client/platform/shell/AppShell.jsx` loads the personal view.
- `e2e/pay-pages.spec.js` opens all three pages and expands a payslip.

- `src/shared/payPages.js` Defines field types and Indian number formatting.
- `src/server/modules/pay/documents.js` Validates records and handles workflow and Accounts events.
- `seeds/demo/pay-pages.js` Creates demo drafts through the service for both projects.
- `src/client/modules/pay/Pages.jsx` Renders records, forms, sign-off exports and loading, empty and retry states.
- `src/client/modules/pay/labels.js` Adds Telugu labels.
- `tests/pay-routes.test.js` Exercises API permissions and approvals.
- `tests/foundation-start.test.js` Checks migrations and seeded audit totals.
- `docs/erp/DB_CHANGES.md` Records rollback requirements.

All three routes were absent before implementation. At 360 px the list pattern puts the selected record immediately below its row and opens a form for editable drafts. At desktop size details sit alongside the list. My Payslips reads only approved runs linked to the signed-in employee. A journal reference from Accounts is required before showing Paid.

- `/payroll/fnf` · Full & Final Settlement · List, record and form.
- `/payroll/my-payslips` · My Payslips · Read-only list and record.
- `/payroll/declarations` · Tax Declarations · List, record and form.

## Checks

The shared pay-pages browser test covers both projects, 360, 390, 768 and 1280 px, XL text, overflow, console errors and touch targets. Reference PNGs were unavailable.

## Combined checks

- All 58 migrations applied. The second demo seed wrote zero rows. Database integrity, foreign keys, migration checksums and audit chains passed.
- Schema lint checked 138 tables. Permission audit matched 415 method and path pairs across 32 roles and 90 permissions.
- The 59 migration checks and 166 unit and integration tests passed. The migration tests are part of the full unit suite.
- ESLint, TypeScript, the production build and the JavaScript bundle budget passed.
- All 261 browser checks passed including reruns. The first pass had 258 successes. The mobile OTP check was isolated from shared cooldown state, the standalone Payroll link was fixed, and the HR navigation check was rerun after a page reload interrupted it.

## Screenshots

![Full & Final Settlement at 360 px](fresh-ui/055/fnf-360.png)

![Full & Final Settlement at 1280 px](fresh-ui/055/fnf-1280.png)

![My Payslips at 360 px](fresh-ui/055/my-payslips-360.png)

![My Payslips at 1280 px](fresh-ui/055/my-payslips-1280.png)

![Tax Declarations at 360 px](fresh-ui/055/declarations-360.png)

![Tax Declarations at 1280 px](fresh-ui/055/declarations-1280.png)

Visual approval: pending with the owner
