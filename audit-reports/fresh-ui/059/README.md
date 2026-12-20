# Payroll reporting review · 058–060

## Server

The checkout ended at HR and had no payroll run tables. The migration `20261220010000_pay_reports.up.sql` and its matching down script extend the existing company, staff and approval records.

| Table | Change |
| --- | --- |
| `pay_runs` | One payroll or wage run per company, project and month. The workflow instance supplies approval status. |
| `pay_lines` | Staff and worker amounts in integer paise, days and hours in thousandths, components, department, payment mode and project/site shares. |
| `hr_designation_history` | Effective assignment dates, staff IDs and linked users. HR edits preserve the previous assignment. |
| `core_feature_flags`, `ui_navigation_entries` | Add the payroll gate and menu entries. |
| `core_report_signoffs` | Existing sign-off and download ledger. Each format uses an idempotent request with audit history. |

All routes below use the `/api/v1` prefix.

| Request | Result |
| --- | --- |
| GET `/pay/home` | Selected month, financial year to date, project splits, trend and runs |
| GET `/pay/reports` | Permitted reports, roles, download history and project choices |
| GET `/pay/reports/:key` | Server-calculated columns, rows and totals for 21 report keys |
| GET `/pay/runs` | Project-scoped periods and statuses |
| GET `/pay/runs/:id` | Scoped run detail and allocations |
| GET `/pay/wage-register` | Wage register and muster roll |
| GET `/workflow/protocol/signoff` | The existing HR_PAY chain resolves payroll and wage approvals. Bank transfers require a separate approved release for the final signature. |
| POST `/core/report-signoffs` | Checks report permission, export format, scope, period, row count and workflow reference |

The payroll gate is `ff.pay.p2402`. The permission baseline adds `pay.run.view`, `pay.run.export`, `pay.run.print`, `pay.salary.view`, `pay.report.cost`, `pay.report.statutory` and `pay.report.bank` for PAY, HRMGR, ACCMGR and DIR. The existing `pay.payroll.create` controls provisioning. No new package or financial posting is required for these read-only reports.

## Review the screens

The signed-in Payroll home links to Reports. The page keeps the project, grouping and period in the URL. The active server supplies all numbers. To reproduce the captures, run `PAY_SAMPLES=audit-reports/fresh-ui/059 npx playwright test e2e/pay-pages.spec.js`.

| Screen | 360 | 390 | 768 | 1280 |
| --- | --- | --- | --- | --- |
| Payroll | [Phone](home-360.png) | [Phone](home-390.png) | [Tablet](home-768.png) | [Desktop](home-1280.png) |
| Payroll reports | [Phone](payroll-360.png) | [Phone](payroll-390.png) | [Tablet](payroll-768.png) | [Desktop](payroll-1280.png) |

The client files are under `src/client/modules/pay/`. The route definitions live in `index.js`, requests in `api.js`, the page in `Payroll.jsx`, English and Telugu labels in `labels.js` and compact styles in `pay.css`. The adapters `reports/payReport.js` and `reports/paySignOff.js` feed the shared print kit. AppShell mounts the authenticated pages. The shared download controls support deferred report loading and sequential downloads.

## Demo reconciliation

The opt-in seed uses fictional amounts for Lakeview Residency and NH-44 Bridge Package. April–December 2026 includes 18 approved salary runs and 18 approved wage runs. Four January drafts are excluded. Employer contributions are included once in staff cost. A 60/40 staff allocation tests project sharing. Unallocated costs appear in the all-projects total. Designations use the assignment effective at month end, falling back to the current staff designation when history is unavailable.

| Measure | Amount |
| --- | ---: |
| Lakeview staff cost | ₹14,38,380 |
| NH-44 staff cost | ₹17,62,020 |
| Unallocated staff cost | ₹8,22,600 |
| Total staff cost | ₹40,23,000 |
| Worker wages | ₹17,14,500 |
| Combined cost | ₹57,37,500 |

The yearly report covers April 2026 through March 2027 with nine paid months. Each summary leaves names blank and shows the chain designations. The two December registers use the sign-in identity and the recorded approvals. The statutory and bank summaries reflect recorded components and payment modes. They are for review only. Official tax certificates, bank submission files and the payroll calculation workflow are separate work.

| Report | Excel | PDF |
| --- | --- | --- |
| Cost by department | [Excel](pay-cost-by-department-2026-12-20-all.xlsx) | [PDF](pay-cost-by-department-2026-12-20-all.pdf) |
| Cost by designation | [Excel](pay-cost-by-designation-2026-12-20-all.xlsx) | [PDF](pay-cost-by-designation-2026-12-20-all.pdf) |
| Cost by month | [Excel](pay-cost-by-month-2026-12-20-all.xlsx) | [PDF](pay-cost-by-month-2026-12-20-all.pdf) |
| Cost by project | [Excel](pay-cost-by-project-2026-12-20-all.xlsx) | [PDF](pay-cost-by-project-2026-12-20-all.pdf) |
| Salary register | [Excel](pay-salary-register-2026-12-20-LVR-A.xlsx) | [PDF](pay-salary-register-2026-12-20-LVR-A.pdf) |
| Trend | [Excel](pay-trend-2026-12-20-all.xlsx) | [PDF](pay-trend-2026-12-20-all.pdf) |
| Wage register | [Excel](pay-wage-register-2026-12-20-LVR-A.xlsx) | [PDF](pay-wage-register-2026-12-20-LVR-A.pdf) |
| Yearly cost | [Excel](pay-yearly-cost-2026-12-20-all.xlsx) | [PDF](pay-yearly-cost-2026-12-20-all.pdf) |

## Verification

- Build, lint, type checking, permission audit and database lint passed. All 40 migrations applied and the second pass was empty. All 59 migration checks passed. Replaying the demo seed wrote zero rows.
- All 131 unit tests passed, including five payroll checks in `tests/pay.test.js` for totals, project access, designation history, allocation rounding, approvals, download replay and print conversion.
- The initial combined browser run passed 208 of 213 tests. One running worker had an older heading assertion and four desktop sign-in checks failed after extensive shared-server logins. All 213 passed across two fresh test servers (111 route checks and 102 other checks).
- Playwright now assigns separate test servers to mobile, tablet and desktop. A focused rerun covering the five affected cases on all three projects passed 15 of 15. The entire 213-test suite has not been repeated in a single invocation with that configuration.
- `e2e/pay-pages.spec.js` checks 360, 390, 768 and 1280 px with normal and enlarged text, filter persistence, project scope, download packs and individual exports. The export checks read back eight Excel workbooks and eight PDFs. The January draft PDF showed NOT APPROVED.

Visual approval: approved by the owner
