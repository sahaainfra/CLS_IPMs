# 056 · Bank verification and personal payslips

## Server and database

- `20261220051400_pay_bank.up.sql` adds the optional four-digit suffix to hr_employee_documents and the ff.pay.pack59 language flag. The down script removes the suffix and the new flag defaults.
- `pay_documents` holds payment mode, hold reason and an optional variance threshold on the existing run line. A run here covers one employee or worker. No second copy of HR bank status is kept.
- `GET /api/v1/pay/runs/:id/warnings?group=` returns the four counts and warnings, optionally filtered by group. Big change compares net pay against prior approved pay when the maker supplies a threshold.
- `GET /api/v1/pay/no-bank?projectId=` groups open bank transfers by person, sums their net paise and checks scoped photo and record access.
- `GET /api/v1/pay/home` uses the same server calculation for the tile and project splits.
- `GET /api/v1/pay/my-payslips` returns approved runs for linked employees, scoped to the signed-in person. English and Hindi are available, with Telugu controlled by ff.pay.pack59.
- `GET /api/v1/pay/my-payslips/:id/pdf?lang=te` checks ownership and language before rendering the company letterhead, masked account and totals. The print service records each download in core_report_signoffs. The monthly card sums project runs, with a separate PDF per run including the signatories from workflow history. The monthly card sums project runs, with a separate PDF per run including the signatories from workflow history. The monthly card sums project runs, with a separate PDF per run including the signatories from workflow history.
- `POST /api/v1/record-files` attaches a passbook or cancelled cheque image as ID_PROOF and BANK_PROOF after upload. Only the optional last four digits are entered as text.
- `POST /api/v1/hr/employees/:id/documents/:docId/verify` reuses independent HR verification. A pending account remains on the list. Bank transfers require a verified account when saving, submitting and approving payment.
- Existing payroll and HR permissions apply. A payroll maker with HR read access and attachment permission may attach bank proof only. An unlinked account cannot read personal payslips.

## Tests

Server tests passed for denied access, project totals, independent proof verification, grouped warning counts, PDF generation in three languages, download history, cross-user denial and hiding disabled Telugu. The two projects start with three and six people missing verified details. Verification reduces both the combined tile and list from nine to eight.

## Changed files

- `src/server/modules/pay/bank.js` calculates warnings and enforces payment eligibility.
- `src/server/modules/pay/documents.js` filters payment sources and checks them again on approval.
- `src/server/modules/pay/home.js` derives the bank count from open runs.
- `src/server/modules/pay/routes.js` registers the API and PDF response.
- `src/server/modules/pay/slips.js` returns permitted languages.
- `src/server/modules/pay/payslipPdf.js` builds the language-specific document.
- `src/server/modules/core/reports.js` selects the payroll sign-off and download log.
- `src/server/modules/core/flags.js` registers the Telugu flag.
- `src/server/modules/core/files/access.js` enforces permitted proof kinds.
- `src/server/modules/core/files/service.js` includes the account suffix in the retry check.
- `src/server/modules/hr/repository.js` stores proof metadata and updates account status.
- `src/server/modules/hr/staff.js` returns bank attachment eligibility.
- `src/shared/payPages.js` defines the additional run fields.
- `seeds/demo/pay-pages.js` supplies open runs linked to existing HR records.
- `src/client/modules/pay/Bank.jsx` displays warnings, person cards and links to HR.
- `src/client/modules/pay/Pages.jsx` adds run checks and reuses request keys on retries.
- `src/client/modules/pay/Slips.jsx` provides language selection and download.
- `src/client/modules/pay/home/PayHomePage.jsx` opens the list from the tile.
- `src/client/modules/pay/labels.js` adds Telugu labels.
- `src/client/modules/pay/pay.css` wraps chips and controls.
- `src/client/modules/hr/Directory.jsx` passes the bank proof kind to the checklist.
- `src/client/modules/hr/Employees.jsx` adds the bank section and reuses the photo sheet.
- `src/client/modules/hr/home/labels.js` translates HR actions.
- `src/client/platform/files/upload.js` carries the optional suffix through offline sync.
- `src/client/platform/print/toPdf.js` positions Indic ligatures and vowel marks using the local fonts.
- `tests/pay-bank.test.js` verifies warning counts and proof review.
- `tests/pay-routes.test.js` covers language choices and private PDF downloads.
- `tests/helpers/catchup.js` handles binary responses.
- `tests/posting-queue.test.js` compares the queue before and after one extra event.
- `tests/foundation-start.test.js` checks flags, migrations and audit totals.
- `e2e/signin.spec.js` isolates the real OTP cooldown between test runs.
- `e2e/pay-home.spec.js` checks person cards, Employee 360 and the photo sheet.
- `e2e/pay-pages.spec.js` checks grouped warnings and PDF download.
- `scripts/permission-audit.mjs` reports the number of registered method and path pairs.
- `docs/erp/DB_CHANGES.md`, `FLAGS.md`, `NAMES_MAP.md` and `CLS_FULLSTACK_STATUS.md` record the migration, gates and routes.

## Checks and limits

Checks covered 360, 390, 768 and 1280 px with XL text. The reference PNGs were unavailable. The cash action opens a draft for review. It requires saving and normal approval. No money moves through the app. Paid requires a picked payment with an Accounts journal reference. Until then, the payslip shows Not yet. No live bank connection or verification of actual bank ownership was attempted.

## Combined checks

- All 58 migrations applied. The second demo seed wrote zero rows. Database integrity, foreign keys, migration checksums and audit chains passed.
- Schema lint checked 138 tables. Permission audit matched 415 method and path pairs across 32 roles and 90 permissions.
- The 59 migration checks and 166 unit and integration tests passed. The migration tests are part of the full unit suite.
- ESLint, TypeScript, the production build and the JavaScript bundle budget passed.
- All 261 browser checks passed including reruns. The first pass had 258 successes. The mobile OTP check was isolated from shared cooldown state, the standalone Payroll link was fixed, and the HR navigation check was rerun after a page reload interrupted it.

## Screenshots

![Dashboard](fresh-ui/056/dashboard-360.png)
![Dashboard](fresh-ui/056/dashboard-1280.png)
![Bank list](fresh-ui/056/bank-list-360.png)
![Bank list](fresh-ui/056/bank-list-1280.png)
![My Payslips](fresh-ui/056/my-payslips-360.png)
![My Payslips](fresh-ui/056/my-payslips-1280.png)

Visual approval: pending with the owner
