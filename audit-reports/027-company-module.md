# 027 · Company set-up verification

## Back end

The existing schema and services cover the five requested changes. This check added no tables, migrations, routes, flags or permissions. Paths below are relative to `/api/v1/core/`. The server tests are in `tests/core-report-signoff.test.js` and the HTTP walk is in `scripts/fullstack_smoke.mjs`.

| Server change | Migration and storage | Route | Test | Result |
|---|---|---|---|---|
| Company print settings | `20261219090000_core_print_settings` · `core_print_settings` | GET and PUT `print-settings` | Invalid margin, dates, retry, scheduled version and current footer in exports | Pass |
| Named signers, deputies and paise limits | `20261219080000_core_reports` · `core_signoff_chains` and `20261219090000_core_print_settings` · `core_signoff_versions` | GET `signoff-chains` and PUT `signoff-chains/:reportKey` | Seven defaults, denied change, duplicate request, return, cycle two, two approvals and active deputy and limit | Pass |
| Multi-record report sign-off | `20261219080000_core_reports` · `core_report_signoffs` | POST and GET `report-signoffs` | Create two-row PDF and workbook records, filter by period, check effective settings and blank unsigned name | Pass |
| Read-only letterhead | `20261218144624_core_foundation` · `core_companies`, `20261219070000_core_admin` · `core_company_profile`, `20261218180000_core_file_meta` · `core_record_files` | GET `letterhead` | Verify CLS Infra and the exact public identity fields, exclude bank information, reject unsigned requests | Pass |
| Report download log | `20261219080000_core_reports` · same `core_report_signoffs` ledger | GET `report-downloads` | Compare both saved records to the administrator log and reject an unauthorised reader with 403 | Pass |

The walk used real Express endpoints on disposable databases. The frame recovery scenario changes passwords, so each scenario starts with its own migrated, twice-seeded database. Both audit chains verified. The company walk used signed-in accounts and the test mailbox for second factors. It verified the company owner’s return remark and the sequence of resubmission, owner approval and Director approval through the workflow API.

- `tests/core-home.test.js` passed for tile permissions, project scope, approvals, record links and Indian digit grouping. The HTTP walk checked 42 series, FY 2026-27, 22 holidays and three open checks, then the separate Lakeview and NH-44 totals.
- `tests/core-routes.test.js` passed for all five registers, including forbidden access, validation, retry, scope, versions and numbering approval. The walk read both projects from each register and confirmed server-side 403 responses for a restricted user.
- The foundation walk also confirmed revision comparison, a GPS photo linked to the replacement revision, number preview without allocation, and the Needs you counts. No new revision or attachment mechanism was introduced.
- All five `ff.core.*` gates resolved on in development and test, including the CLS company context. The audit checked the permission baseline, including the SYSADM grants for company management and download history. Letterhead and role-only chain reads require a signed-in user. Named chain information and changes have additional permission checks.

## Screen review

Compared the 390 px and 1280 px dashboard captures with `25-core-phone.png` and `25-core-web.png`. The four tile values, six work records, project grouping and chart pairs (36/30, 3/4, 2/1) match. The phone uses two columns of tiles and an inline detail. The desktop shows the selected record beside the list.

- The New number series action now checks create permission and opens the draft immediately for the chosen project. The tile continues to open the register. Cancelling removes the draft query.
- The selected record now displays the project name returned by the dashboard. The shared detail panel’s demo label is hidden for this module. A separate browser test renames a project in a disposable database and checks the displayed name.
- The owner’s compact shell keeps the plain text brand, desktop sidebar, breadcrumbs and toolbar camera. Home, My Work, Chat, My Day and More remain in that order with Chat enlarged in the centre. The references show an earlier logo and navigation.
- The live dashboard includes an update time, links to the five registers, full project names and a Done filter for live items. The supplied image labels those two completed items On track. The shared kit uses the status word and step bar, and the financial year uses standard text colour.
- The selected holiday record supports Open. The reference’s Next step, Photo and Remind shortcuts depend on actions the holiday register does not provide. Prompt 023 makes them conditional. Numbering approval is available on the record itself.

## Page patterns and kit use

| Surface | Pattern and components |
|---|---|
| Company set-up home | Module dashboard with ModuleHome, WorkList, DetailPanel, StepBar, chart and project controls |
| Company Settings | Settings sections and form with shared API states and tab controls |
| Print and reports | Settings tab with the shared report preview, export and approval components |
| Financial Years | Grouped searchable list with status and inline form |
| Numbering | Grouped searchable list with draft form, Status and ApprovalProtocol |
| Parameters | Grouped searchable list with inline validation and status |
| Holidays | Grouped searchable list with calendar forms and status |

All surfaces use the kit. Four registers use the existing expandable list and form layout at desktop widths. These are the exceptions to the general two-pane list convention. The dashboard uses the two-pane layout. The owner’s layout was preserved. Code review confirmed loading skeletons, short empty states, status words and retry controls. Browser checks exercised the empty filter, keyboard selection, touch targets, overflow, XL controls and console errors.

## Changed files

- `scripts/fullstack_smoke.mjs` adds flag checks, independent fixtures, HTTP methods and status assertions, retry keys and the company walk.
- `src/client/modules/core/home/homeConfig.js` gives the main action a create permission and draft destination.
- `src/client/modules/core/home/CoreHomePage.jsx` preserves project scope on the draft link and supplies current project labels.
- `src/client/modules/core/home/dashboard.css` scopes the selected project caption to the detail panel.
- `src/client/modules/core/SetupPage.jsx` opens and cancels the requested draft with server edit rights.
- `e2e/core-home.spec.js` checks direct creation and cancellation and captures home and draft screens.
- `e2e/core-pages.spec.js` checks the project label and captures all five pages plus Print and reports.
- `docs/erp/CLS_FULLSTACK_STATUS.md` links this module verification.
- `audit-reports/027-company-module.md` records the checks and remaining visual differences.
- `audit-reports/fresh-ui/25-core/` contains nine images per width.

## Check results

| Check | Output |
|---|---|
| Fresh migrate and two demo seeds | 24 migrations applied. First run wrote 1,115 rows including audit. Second run wrote 0. |
| Migration check, DB lint and DB check | 59 passed, 62 tables checked. Integrity, foreign keys, migration checksums and company audit verified. |
| Schema comparison | No erp:schema-diff script exists. Compared all 278 SQLite schema entries with the Prompt 026 database. Identical. |
| Permission audit | Passed for 30 roles and 62 permissions, including 15 company administration routes. |
| Full-stack smoke | Both scenarios passed and both audit chains verified. |
| Lint, typecheck, production build and bundle budget | Passed. |
| npm test | 98 unit tests and 156 browser tests passed. |
| erp:route-check | 75 passed across three projects. |
| CORE_CHECK=1 npx playwright test e2e/core-home.spec.js e2e/core-pages.spec.js | 24 passed including the additional project rename test on mobile, tablet and desktop. No browser console errors. |

The project rename test was added after the full suite started. The focused rerun covered the final company code and generated the images below. Chromium emulated 360, 390, 768 and 1280 px widths. Physical devices and live message delivery were outside this test. The sign-in tests ran without a live relay. Full-page images move the bottom bar to the page end to keep the rows visible. Home and draft viewport images preserve its normal fixed position.

## Screenshots

- [company-settings-1280](fresh-ui/25-core/company-settings-1280.png)
- [company-settings-360](fresh-ui/25-core/company-settings-360.png)
- [company-settings-390](fresh-ui/25-core/company-settings-390.png)
- [company-settings-768](fresh-ui/25-core/company-settings-768.png)
- [company-settings-print-1280](fresh-ui/25-core/company-settings-print-1280.png)
- [company-settings-print-360](fresh-ui/25-core/company-settings-print-360.png)
- [company-settings-print-390](fresh-ui/25-core/company-settings-print-390.png)
- [company-settings-print-768](fresh-ui/25-core/company-settings-print-768.png)
- [draft-1280](fresh-ui/25-core/draft-1280.png)
- [draft-360](fresh-ui/25-core/draft-360.png)
- [draft-390](fresh-ui/25-core/draft-390.png)
- [draft-768](fresh-ui/25-core/draft-768.png)
- [financial-years-1280](fresh-ui/25-core/financial-years-1280.png)
- [financial-years-360](fresh-ui/25-core/financial-years-360.png)
- [financial-years-390](fresh-ui/25-core/financial-years-390.png)
- [financial-years-768](fresh-ui/25-core/financial-years-768.png)
- [full-1280](fresh-ui/25-core/full-1280.png)
- [full-360](fresh-ui/25-core/full-360.png)
- [full-390](fresh-ui/25-core/full-390.png)
- [full-768](fresh-ui/25-core/full-768.png)
- [holidays-1280](fresh-ui/25-core/holidays-1280.png)
- [holidays-360](fresh-ui/25-core/holidays-360.png)
- [holidays-390](fresh-ui/25-core/holidays-390.png)
- [holidays-768](fresh-ui/25-core/holidays-768.png)
- [home-1280](fresh-ui/25-core/home-1280.png)
- [home-360](fresh-ui/25-core/home-360.png)
- [home-390](fresh-ui/25-core/home-390.png)
- [home-768](fresh-ui/25-core/home-768.png)
- [numbering-1280](fresh-ui/25-core/numbering-1280.png)
- [numbering-360](fresh-ui/25-core/numbering-360.png)
- [numbering-390](fresh-ui/25-core/numbering-390.png)
- [numbering-768](fresh-ui/25-core/numbering-768.png)
- [parameters-1280](fresh-ui/25-core/parameters-1280.png)
- [parameters-360](fresh-ui/25-core/parameters-360.png)
- [parameters-390](fresh-ui/25-core/parameters-390.png)
- [parameters-768](fresh-ui/25-core/parameters-768.png)

Visual approval: pending with the owner
