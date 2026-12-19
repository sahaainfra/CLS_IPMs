# 024 · Company administration

## Database and services

- `migrations/20261219070000_core_admin.up.sql` adds two tables and registers an independent reviewer for new series created by System Administrators.
- `migrations/20261219070000_core_admin.down.sql` removes the two new tables on rollback and retains the workflow definition if referenced.
- `core_company_profile` holds company initials, PAN and CIN alongside the existing company record.
- `core_setup_requests` stores the request fingerprint and response per company, user and key so a retry returns the same result.
- `wf_definitions` gains CORE_SERIES_ADMIN version 1. The IT Administrator reviews these submissions without gaining setup edit rights. Existing demo approvals keep their reviewer.

Both tables include `id`, `company_id`, `created_at`, `created_by`, `updated_at`, `updated_by`, `deleted_at` and `version`. The profile adds `logo`, `pan` and `cin`. The request table adds `request_key`, `fingerprint` and `result`. Inserts and updates record the actor and before and after values in the audit chain. Submission and review reuse workflow history events.

Existing company, year, series, parameter, GST and holiday tables remain the source of business records. Lakeview Residency (LVR-A) and NH-44 Bridge Package (NH44-B) already had rows for all five pages.

### API under /api/v1/core

| Method | Path | Result |
|---|---|---|
| GET | /company-settings | Company profile, accessible years and permitted sample report data |
| PATCH | /company-settings | Update company identity, address and tax fields with a company role |
| GET | /financial-years | List accessible years or read a record |
| POST | /financial-years | Create an April to March year for one project |
| PATCH | /financial-years | Open or close a year |
| GET | /numbering | Read project series and workflow status |
| POST | /numbering | Create a draft for an open year |
| PATCH | /numbering | Edit a draft title |
| POST | /numbering/submit | Send a draft to the approval protocol |
| GET | /parameters | Read project values and GST items |
| POST | /parameters | Add a project parameter |
| PATCH | /parameters | Update a value or GST place of supply |
| GET | /holidays | Read calendars and dated holidays |
| POST | /holidays | Add a date in a configured calendar |
| PATCH | /holidays | Edit the date or description |
| GET | /setup | Extend existing records with version, maker and numbering details |

The service checks company, project and page permissions. Reads support all accessible projects or one project. Writes require an Idempotency-Key and run with audit logging in a transaction. The existing workflow handles protocol display, decisions, withdrawal and resubmission.

The existing five navigation entries and flags remain in use. The service checks `ff.core.p0103` and `ff.core.setup`, plus `ff.core.numbering` for series. Approvals use `ff.workflow.protocol`. The new grants for SYSADM are `core.settings.edit`, `core.fy.edit`, `core.numbering.create`, `core.param.edit` and `core.holidays.edit`.

### Server verification

All 15 new operations passed allowed-user (200) and denied-user (403) tests through Express. Tests also covered invalid input (422), cross-project access, stale versions and conflicting retries (409), GST resolution, independent approval, return with a comment, resubmission, closed years and audit verification.

## Screen review at 360 px

All five original pages fit the viewport and passed control sizing. The main issues were missing data and long or incomplete forms. I used the **settings** pattern with shared controls, project groupings, expandable records and inline editing.

| Page | Original finding | Change |
|---|---|---|
| Company Settings | Long form with blank initial address and browser-only saves | Kept Company, Tax, FY and Print tabs and connected them to saved records |
| Financial Years | Two company rows with no project or edit action | Show project years and open or close them inline |
| Numbering | Three examples and local drafts without review | Show real drafts, approval history and submission |
| Parameters | Fixed store and GST examples | Edit project values and item tax settings |
| Holidays | Example Republic Day and calendar summary | Show actual dates for each project and edit entries |

The shared compact frame, plain product name and centered Chat button remain unchanged. The screens use status words, Indian number grouping, loading skeletons, empty messages and retry actions.

## Implementation files

- `src/server/modules/core/admin.js` validates, authorizes, reads and writes setup records.
- `src/server/modules/core/routes.js` mounts the 15 operations listed above.
- `src/server/modules/core/setup.js` exposes record details and chooses the reviewer chain.
- `src/server/modules/core/numbering/repository.js` checks the assignment for the requested project and year.
- `src/server/modules/core/numbering/service.js` restricts new series to approved assignments in open years.
- `src/server/modules/registry.js` registers the two tables.
- `src/server/platform/workflow/chains.js` defines the IT Administrator review step.
- `src/client/modules/core/CompanySettings.jsx` loads, saves and previews the shared company profile.
- `src/client/modules/core/api/index.js` reads the authenticated settings endpoint.
- `src/client/modules/core/SetupPage.jsx` provides the four project registers, editors and approval controls.
- `src/client/modules/core/setup.css` sizes forms and rows for phone, tablet and desktop.
- `src/client/modules/core/home/labels.js` supplies English and Telugu page labels.
- `src/client/modules/workflow/labels.js` adds reviewer role translations.
- `src/client/modules/iam/records.js` removes fixed company examples.
- `src/client/platform/workdesk/AdminPage.jsx` routes signed-in users to the setup pages and removes the local numbering editor.
- `src/client/platform/print/reportDocument.js` handles unavailable amounts and hides restricted project details.
- `tests/core-routes.test.js` covers the five pages with authenticated API requests.
- `tests/foundation-start.test.js` checks the updated schema and startup totals.
- `scripts/permission-audit.mjs` checks the administration routes and permission mapping.
- `docs/erp/PERMISSION_BASELINE.json` records the new grants.
- `docs/erp/DB_CHANGES.md` records the migration.
- `docs/erp/CLS_FULLSTACK_STATUS.md` updates route and table counts.
- `e2e/core-pages.spec.js` exercises all five pages, print, downloads, reloads and approval submission.

## Check outputs

- Fresh migration applied 22 migrations. Demo seeding wrote 1,115 changes including audit rows, then zero on repeat.
- A copy of the Prompt 023 database applied one migration. Both seed runs wrote zero rows. Schema, checksums, foreign keys, integrity and audit chain passed.
- Database lint checked 58 tables. Permission audit covered 30 roles and 60 permissions. Migration checks passed 59 tests.
- Lint, typecheck, production build, bundle budget and the foundation API walk passed.
- The focused Playwright run passed 12 tests. The checks covered 360, 390, 768 and 1280 px, XL text, horizontal overflow, 44 px targets and console errors. The company tests used a production build with isolated seeded servers. A first full run reached the shared login limit (HTTP 429). Isolating the page logins kept the existing rate limits intact.
- The full rerun passed 95 unit and integration tests and 150 browser tests. All 72 route checks passed.

## Scope and limitations

Existing browser-only drafts were not imported. The demo holiday calendars cover 2027. Users need project view permission to see project figures in sample exports. Tests used isolated databases. Running the migration on a deployed database remains a deployment step.

## Screenshots

- [approval-1280](fresh-ui/024/approval-1280.png)
- [approval-360](fresh-ui/024/approval-360.png)
- [approval-390](fresh-ui/024/approval-390.png)
- [approval-768](fresh-ui/024/approval-768.png)
- [company-settings-1280](fresh-ui/024/company-settings-1280.png)
- [company-settings-360](fresh-ui/024/company-settings-360.png)
- [company-settings-390](fresh-ui/024/company-settings-390.png)
- [company-settings-768](fresh-ui/024/company-settings-768.png)
- [company-settings-print-1280](fresh-ui/024/company-settings-print-1280.png)
- [company-settings-print-360](fresh-ui/024/company-settings-print-360.png)
- [company-settings-print-390](fresh-ui/024/company-settings-print-390.png)
- [company-settings-print-768](fresh-ui/024/company-settings-print-768.png)
- [financial-years-1280](fresh-ui/024/financial-years-1280.png)
- [financial-years-360](fresh-ui/024/financial-years-360.png)
- [financial-years-390](fresh-ui/024/financial-years-390.png)
- [financial-years-768](fresh-ui/024/financial-years-768.png)
- [holidays-1280](fresh-ui/024/holidays-1280.png)
- [holidays-360](fresh-ui/024/holidays-360.png)
- [holidays-390](fresh-ui/024/holidays-390.png)
- [holidays-768](fresh-ui/024/holidays-768.png)
- [numbering-1280](fresh-ui/024/numbering-1280.png)
- [numbering-360](fresh-ui/024/numbering-360.png)
- [numbering-390](fresh-ui/024/numbering-390.png)
- [numbering-768](fresh-ui/024/numbering-768.png)
- [parameters-1280](fresh-ui/024/parameters-1280.png)
- [parameters-360](fresh-ui/024/parameters-360.png)
- [parameters-390](fresh-ui/024/parameters-390.png)
- [parameters-768](fresh-ui/024/parameters-768.png)

Visual approval: pending with the owner
