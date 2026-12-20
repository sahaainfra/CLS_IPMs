# 054 · Payroll pages 7–12

## Server and database

- `pay_documents` stores company and project, PAY number, effective date, version, state, validated details, integer paise and optional source. Reused without adding a parallel wage ledger.
- `20261220051200_pay_pages_54.up.sql` adds six entries in ui_navigation_entries.
- `20261220051200_pay_pages_54.down.sql` reverses these changes.
- Existing ff.pay.p0801, pay.payroll.view and pay.payroll.create gate the pages and service. Review uses the shared workflow, HR Manager and Director with maker exclusion. Writes use audit and replay protection.

- `GET /api/v1/pay/pages/wage-runs` lists Wage Run.
- `GET /api/v1/pay/pages/wage-runs/:id` reads one scoped record.
- `POST /api/v1/pay/pages/wage-runs` creates a numbered draft.
- `PUT /api/v1/pay/pages/wage-runs/:id` updates a versioned draft.
- `POST /api/v1/pay/pages/wage-runs/:id/submit` opens a review.
- `GET /api/v1/pay/pages/wage-register` lists Wage Register & Muster Roll.
- `GET /api/v1/pay/pages/wage-register/:id` reads one scoped record.
- `GET /api/v1/pay/pages/contractor-wages` lists Contractor Wage Verification.
- `GET /api/v1/pay/pages/contractor-wages/:id` reads one scoped record.
- `POST /api/v1/pay/pages/contractor-wages` creates a numbered draft.
- `PUT /api/v1/pay/pages/contractor-wages/:id` updates a versioned draft.
- `POST /api/v1/pay/pages/contractor-wages/:id/submit` opens a review.
- `GET /api/v1/pay/pages/compliance` lists Statutory Calendar & Filings.
- `GET /api/v1/pay/pages/compliance/:id` reads one scoped record.
- `POST /api/v1/pay/pages/compliance` creates a numbered draft.
- `PUT /api/v1/pay/pages/compliance/:id` updates a versioned draft.
- `POST /api/v1/pay/pages/compliance/:id/submit` opens a review.
- `GET /api/v1/pay/pages/registers` lists Labour Registers, Form 16 & Bonus / Gratuity.
- `GET /api/v1/pay/pages/registers/:id` reads one scoped record.
- `POST /api/v1/pay/pages/registers` creates a numbered draft.
- `PUT /api/v1/pay/pages/registers/:id` updates a versioned draft.
- `POST /api/v1/pay/pages/registers/:id/submit` opens a review.
- `GET /api/v1/pay/pages/posting` lists Post Payroll & Create Payment.
- `GET /api/v1/pay/pages/posting/:id` reads one scoped record.
- `POST /api/v1/pay/pages/posting` creates a numbered draft.
- `PUT /api/v1/pay/pages/posting/:id` updates a versioned draft.
- `POST /api/v1/pay/pages/posting/:id/submit` opens a review.
- `POST /api/v1/workflow/tasks/:id/act` handles the review and final approval.

The server tests cover authorized reads and writes, denied calls, invalid input, project access, retries and stale versions. The Accounts events are `pay.wages.approved`, `pay.contractor.approved`, `pay.filing.approved`, `pay.benefit.approved` for bonus or gratuity, and `pay.payment.approved`. Payment requests use approved pay, reject duplicate sources and enter the Accounts queue on approval. No bank transaction, government submission or certified tax form is issued.

## Files and layout

- `src/shared/payPages.js` Defines field types and Indian number formatting.
- `src/server/modules/pay/documents.js` Validates records and handles workflow and Accounts events.
- `seeds/demo/pay-pages.js` Creates demo drafts through the service for both projects.
- `src/client/modules/pay/Pages.jsx` Renders records, forms, sign-off exports and loading, empty and retry states.
- `src/client/modules/pay/labels.js` Adds Telugu labels.
- `tests/pay-routes.test.js` Exercises API permissions and approvals.
- `tests/foundation-start.test.js` Checks migrations and seeded audit totals.
- `docs/erp/DB_CHANGES.md` Records rollback requirements.

All six routes were absent before implementation. At 360 px the list pattern puts the selected record immediately below its row and opens a form for editable drafts. At desktop size details sit alongside the list. The register reads its source runs directly.

- `/payroll/wage-runs` · Wage Run · List, record and form.
- `/payroll/wage-register` · Wage Register & Muster Roll · Read-only list and record.
- `/payroll/contractor-wages` · Contractor Wage Verification · List, record and form.
- `/payroll/compliance` · Statutory Calendar & Filings · List, record and form.
- `/payroll/registers` · Labour Registers, Form 16 & Bonus / Gratuity · List, record and form.
- `/payroll/posting` · Post Payroll & Create Payment · List, record and form.

## Checks

The shared pay-pages browser test covers both projects, 360, 390, 768 and 1280 px, XL text, overflow, console errors and touch targets. Reference PNGs were unavailable.

## Combined checks

- All 58 migrations applied. The second demo seed wrote zero rows. Database integrity, foreign keys, migration checksums and audit chains passed.
- Schema lint checked 138 tables. Permission audit matched 415 method and path pairs across 32 roles and 90 permissions.
- The 59 migration checks and 166 unit and integration tests passed. The migration tests are part of the full unit suite.
- ESLint, TypeScript, the production build and the JavaScript bundle budget passed.
- All 261 browser checks passed including reruns. The first pass had 258 successes. The mobile OTP check was isolated from shared cooldown state, the standalone Payroll link was fixed, and the HR navigation check was rerun after a page reload interrupted it.

## Screenshots

![Wage Run at 360 px](fresh-ui/054/wage-runs-360.png)

![Wage Run at 1280 px](fresh-ui/054/wage-runs-1280.png)

![Wage Register & Muster Roll at 360 px](fresh-ui/054/wage-register-360.png)

![Wage Register & Muster Roll at 1280 px](fresh-ui/054/wage-register-1280.png)

![Contractor Wage Verification at 360 px](fresh-ui/054/contractor-wages-360.png)

![Contractor Wage Verification at 1280 px](fresh-ui/054/contractor-wages-1280.png)

![Statutory Calendar & Filings at 360 px](fresh-ui/054/compliance-360.png)

![Statutory Calendar & Filings at 1280 px](fresh-ui/054/compliance-1280.png)

![Labour Registers, Form 16 & Bonus / Gratuity at 360 px](fresh-ui/054/registers-360.png)

![Labour Registers, Form 16 & Bonus / Gratuity at 1280 px](fresh-ui/054/registers-1280.png)

![Post Payroll & Create Payment at 360 px](fresh-ui/054/posting-360.png)

![Post Payroll & Create Payment at 1280 px](fresh-ui/054/posting-1280.png)

Visual approval: pending with the owner
