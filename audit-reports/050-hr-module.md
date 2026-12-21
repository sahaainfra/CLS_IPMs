# CLS Infra ERP · 050 · Staff and HR module check

## Server verification

The check reuses 25 HR tables, 43 database migrations and 179 HR endpoints. No new route, migration or permission was needed. The register and dashboard use their service guards. The other 177 method and path pairs have unique declarations and permission keys in the baseline. All paths below use `/api/v1`.

| Server change | Migration | Route | Test | Result |
|---|---|---|---|---|
| Required designation and the company opt-out | 20261220020000 | POST hr/employees | hr-designation | Pass |
| Counts and legacy filter | 20261220020000 | GET hr/employees/counts and hr/employees | hr-routes, hr-designation | Pass |
| Effective assignment history | 20261220020000 | PUT hr/employees/:id and GET hr/employees/:id/designation-history | hr-designation, API walk | Pass |
| Profile sign-off without staff link | 20261220020000 | Report sign-off service | hr-designation | Pass |
| Uploader denial and second reviewer | 20261220030000 | POST hr/employees/:id/documents/:docId/verify | hr-routes, hr-pages | Pass |
| Dated proofs, licences and certifications | 20261220030000 | GET hr/expiry and hr/home | hr-home, API walk | Pass |
| Consent, file, GPS, outside status, offline retry | 20261220030000 | POST hr/punch | hr-routes, hr-pages | Pass |
| Numbered claim, return, cycle 2 and approval history | 20261220000000 | POST hr/expenses/claim, workflow/tasks/:id/act and workflow/instances/:id/resubmit | API walk, hr-routes | Pass |

The API walk signs in once per account, verifies denied access, reads Lakeview alerts and assignment counts, submits a numbered claim twice with one key, returns it with a remark, corrects it and checks three independent approvals in cycle 2. The audit chain verifies after the walk. Existing HR file attachments use core storage. Approved HR records stay locked. The foundation revision tests exercise the shared revision protocol independently. No HR screen starts a post-approval revision in this step.

## Interface review

Compared the live 390 and 1280 px home with the supplied Step 04 phone and web references. The four tiles, project breakdowns, project groups, record detail and workforce chart remain. Present today now uses the green kit tone. The approved compact frame keeps the text name, desktop sidebar, toolbar camera and centred phone Chat. It replaces the earlier reference navigation. Real data shows eight tasks including three completed items, uses Harish M for the linked staff record, and reports zero unassigned staff after the three corrections. Expiry alerts appear below the dashboard. The selected row opens the authorized record. The pictured reminder and direct workflow shortcuts are absent where the dashboard supplies no such action.

All 78 live routes share StaffPages and the workdesk API states. The inventory below identifies each primary pattern. Overview and workforce use dashboard cards. Directory and worker cards, attendance capture, calendars, matrices and printable cards use specialised layouts in the shared frame. These are exceptions to the generic split list view. Some register and form layouts use workdesk rows and CSS with native fields instead of the complete generic page components. No route sits outside the shared shell.

## Changed files

- `scripts/fullstack_smoke.mjs` checks HR flags and runs the authenticated HR walk with shared sessions.
- `tests/hr-routes.test.js` checks the route registry against the permission baseline.
- `src/client/modules/hr/home/homeConfig.js` selects the existing positive attendance tone.
- `e2e/hr-home.spec.js` verifies that tone and captures the scoped dashboard.
- `e2e/hr-pages.spec.js` supplies deterministic test GPS and uses the live capture helper.
- `e2e/hr-review.js` runs the shared sizing review and saves the first checked state of each route and width.
- `docs/erp/CLS_FULLSTACK_STATUS.md` records the milestone.

## Checks

Migration and 59 foundation checks passed. The seed wrote 7,664 rows including audit, then zero. Database lint checked 94 tables. The permission audit checked 26 IAM routes, 30 roles and 75 permissions. The HR registry test adds coverage for the 177 declared routes. Development, test and CLS HR flags were enabled. Lint, typecheck, production build, bundle limits and full-stack smoke passed.

npm test passed 133 unit and integration tests and 228 browser tests. Separate runs passed 120 route checks, 87 HR checks and 30 screenshot checks.

The repository has no erp:schema-diff command. The database checker verifies integrity, foreign keys, schema, migration checksums and audit chains. Browser checks exercise normal and enlarged text, page width, target sizes and console errors at 360, 390, 768 and 1280 px. Geolocation and uploaded test images are simulated. Device hardware and surveyed boundaries were outside this check.

## Screenshots

| Page | Primary pattern | Screens |
|---|---|---|
| 00 · Staff and HR | Dashboard | [360 px](fresh-ui/21-hr/050-00-360.png) · [390 px](fresh-ui/21-hr/050-00-390.png) · [1280 px](fresh-ui/21-hr/050-00-1280.png) |
| 01 · HR Overview | Dashboard | [360 px](fresh-ui/21-hr/050-01-360.png) · [390 px](fresh-ui/21-hr/050-01-390.png) · [1280 px](fresh-ui/21-hr/050-01-1280.png) |
| 02 · Workforce Dashboard | Dashboard | [360 px](fresh-ui/21-hr/050-02-360.png) · [390 px](fresh-ui/21-hr/050-02-390.png) · [1280 px](fresh-ui/21-hr/050-02-1280.png) |
| 03 · Employee Directory | List | [360 px](fresh-ui/21-hr/050-03-360.png) · [390 px](fresh-ui/21-hr/050-03-390.png) · [1280 px](fresh-ui/21-hr/050-03-1280.png) |
| 04 · Employee 360 | Record | [360 px](fresh-ui/21-hr/050-04-360.png) · [390 px](fresh-ui/21-hr/050-04-390.png) · [1280 px](fresh-ui/21-hr/050-04-1280.png) |
| 05 · New Employee | Form | [360 px](fresh-ui/21-hr/050-05-360.png) · [390 px](fresh-ui/21-hr/050-05-390.png) · [1280 px](fresh-ui/21-hr/050-05-1280.png) |
| 06 · Manpower Requisitions | List | [360 px](fresh-ui/21-hr/050-06-360.png) · [390 px](fresh-ui/21-hr/050-06-390.png) · [1280 px](fresh-ui/21-hr/050-06-1280.png) |
| 07 · Requisition | Record | [360 px](fresh-ui/21-hr/050-07-360.png) · [390 px](fresh-ui/21-hr/050-07-390.png) · [1280 px](fresh-ui/21-hr/050-07-1280.png) |
| 08 · New Requisition | Form | [360 px](fresh-ui/21-hr/050-08-360.png) · [390 px](fresh-ui/21-hr/050-08-390.png) · [1280 px](fresh-ui/21-hr/050-08-1280.png) |
| 09 · Candidate Pipeline | Board or matrix | [360 px](fresh-ui/21-hr/050-09-360.png) · [390 px](fresh-ui/21-hr/050-09-390.png) · [1280 px](fresh-ui/21-hr/050-09-1280.png) |
| 10 · Candidate | Record | [360 px](fresh-ui/21-hr/050-10-360.png) · [390 px](fresh-ui/21-hr/050-10-390.png) · [1280 px](fresh-ui/21-hr/050-10-1280.png) |
| 11 · Offers | List | [360 px](fresh-ui/21-hr/050-11-360.png) · [390 px](fresh-ui/21-hr/050-11-390.png) · [1280 px](fresh-ui/21-hr/050-11-1280.png) |
| 12 · Offer Builder | Form | [360 px](fresh-ui/21-hr/050-12-360.png) · [390 px](fresh-ui/21-hr/050-12-390.png) · [1280 px](fresh-ui/21-hr/050-12-1280.png) |
| 13 · Onboarding Checklist | Record | [360 px](fresh-ui/21-hr/050-13-360.png) · [390 px](fresh-ui/21-hr/050-13-390.png) · [1280 px](fresh-ui/21-hr/050-13-1280.png) |
| 14 · Shifts | Settings | [360 px](fresh-ui/21-hr/050-14-360.png) · [390 px](fresh-ui/21-hr/050-14-390.png) · [1280 px](fresh-ui/21-hr/050-14-1280.png) |
| 15 · Shift Editor | Form | [360 px](fresh-ui/21-hr/050-15-360.png) · [390 px](fresh-ui/21-hr/050-15-390.png) · [1280 px](fresh-ui/21-hr/050-15-1280.png) |
| 16 · Attendance Policies | Settings | [360 px](fresh-ui/21-hr/050-16-360.png) · [390 px](fresh-ui/21-hr/050-16-390.png) · [1280 px](fresh-ui/21-hr/050-16-1280.png) |
| 17 · Policy Rules Editor | Form | [360 px](fresh-ui/21-hr/050-17-360.png) · [390 px](fresh-ui/21-hr/050-17-390.png) · [1280 px](fresh-ui/21-hr/050-17-1280.png) |
| 18 · Policy Assignment | Form | [360 px](fresh-ui/21-hr/050-18-360.png) · [390 px](fresh-ui/21-hr/050-18-390.png) · [1280 px](fresh-ui/21-hr/050-18-1280.png) |
| 19 · Punch In/Out | Form | [360 px](fresh-ui/21-hr/050-19-360.png) · [390 px](fresh-ui/21-hr/050-19-390.png) · [1280 px](fresh-ui/21-hr/050-19-1280.png) |
| 20 · Crew Punch | Form | [360 px](fresh-ui/21-hr/050-20-360.png) · [390 px](fresh-ui/21-hr/050-20-390.png) · [1280 px](fresh-ui/21-hr/050-20-1280.png) |
| 21 · Kiosk Mode | Form | [360 px](fresh-ui/21-hr/050-21-360.png) · [390 px](fresh-ui/21-hr/050-21-390.png) · [1280 px](fresh-ui/21-hr/050-21-1280.png) |
| 22 · Attendance Anomalies | List | [360 px](fresh-ui/21-hr/050-22-360.png) · [390 px](fresh-ui/21-hr/050-22-390.png) · [1280 px](fresh-ui/21-hr/050-22-1280.png) |
| 23 · Attendance Today | List | [360 px](fresh-ui/21-hr/050-23-360.png) · [390 px](fresh-ui/21-hr/050-23-390.png) · [1280 px](fresh-ui/21-hr/050-23-1280.png) |
| 24 · Monthly Attendance Register | Board or matrix | [360 px](fresh-ui/21-hr/050-24-360.png) · [390 px](fresh-ui/21-hr/050-24-390.png) · [1280 px](fresh-ui/21-hr/050-24-1280.png) |
| 25 · Daily Attendance | Board or matrix | [360 px](fresh-ui/21-hr/050-25-360.png) · [390 px](fresh-ui/21-hr/050-25-390.png) · [1280 px](fresh-ui/21-hr/050-25-1280.png) |
| 26 · Regularisation Request | Form | [360 px](fresh-ui/21-hr/050-26-360.png) · [390 px](fresh-ui/21-hr/050-26-390.png) · [1280 px](fresh-ui/21-hr/050-26-1280.png) |
| 27 · Overtime Request | Form | [360 px](fresh-ui/21-hr/050-27-360.png) · [390 px](fresh-ui/21-hr/050-27-390.png) · [1280 px](fresh-ui/21-hr/050-27-1280.png) |
| 28 · Attendance Approvals | List | [360 px](fresh-ui/21-hr/050-28-360.png) · [390 px](fresh-ui/21-hr/050-28-390.png) · [1280 px](fresh-ui/21-hr/050-28-1280.png) |
| 29 · Period Lock | Settings | [360 px](fresh-ui/21-hr/050-29-360.png) · [390 px](fresh-ui/21-hr/050-29-390.png) · [1280 px](fresh-ui/21-hr/050-29-1280.png) |
| 30 · Apply Leave | Form | [360 px](fresh-ui/21-hr/050-30-360.png) · [390 px](fresh-ui/21-hr/050-30-390.png) · [1280 px](fresh-ui/21-hr/050-30-1280.png) |
| 31 · My Leave | List | [360 px](fresh-ui/21-hr/050-31-360.png) · [390 px](fresh-ui/21-hr/050-31-390.png) · [1280 px](fresh-ui/21-hr/050-31-1280.png) |
| 32 · Leave Approvals | List | [360 px](fresh-ui/21-hr/050-32-360.png) · [390 px](fresh-ui/21-hr/050-32-390.png) · [1280 px](fresh-ui/21-hr/050-32-1280.png) |
| 33 · Team Leave Calendar | Board or matrix | [360 px](fresh-ui/21-hr/050-33-360.png) · [390 px](fresh-ui/21-hr/050-33-390.png) · [1280 px](fresh-ui/21-hr/050-33-1280.png) |
| 34 · Leave Balance Report | Board or matrix | [360 px](fresh-ui/21-hr/050-34-360.png) · [390 px](fresh-ui/21-hr/050-34-390.png) · [1280 px](fresh-ui/21-hr/050-34-1280.png) |
| 35 · Leave Types & Rules | Settings | [360 px](fresh-ui/21-hr/050-35-360.png) · [390 px](fresh-ui/21-hr/050-35-390.png) · [1280 px](fresh-ui/21-hr/050-35-1280.png) |
| 36 · Year-End Processing | Settings | [360 px](fresh-ui/21-hr/050-36-360.png) · [390 px](fresh-ui/21-hr/050-36-390.png) · [1280 px](fresh-ui/21-hr/050-36-1280.png) |
| 37 · Workers Register | List | [360 px](fresh-ui/21-hr/050-37-360.png) · [390 px](fresh-ui/21-hr/050-37-390.png) · [1280 px](fresh-ui/21-hr/050-37-1280.png) |
| 38 · Register Worker | Form | [360 px](fresh-ui/21-hr/050-38-360.png) · [390 px](fresh-ui/21-hr/050-38-390.png) · [1280 px](fresh-ui/21-hr/050-38-1280.png) |
| 39 · Worker | Record | [360 px](fresh-ui/21-hr/050-39-360.png) · [390 px](fresh-ui/21-hr/050-39-390.png) · [1280 px](fresh-ui/21-hr/050-39-1280.png) |
| 40 · Labour Contractors | List | [360 px](fresh-ui/21-hr/050-40-360.png) · [390 px](fresh-ui/21-hr/050-40-390.png) · [1280 px](fresh-ui/21-hr/050-40-1280.png) |
| 41 · Contractor compliance | Record | [360 px](fresh-ui/21-hr/050-41-360.png) · [390 px](fresh-ui/21-hr/050-41-390.png) · [1280 px](fresh-ui/21-hr/050-41-1280.png) |
| 42 · Wage Rates & Minimum Wages | Settings | [360 px](fresh-ui/21-hr/050-42-360.png) · [390 px](fresh-ui/21-hr/050-42-390.png) · [1280 px](fresh-ui/21-hr/050-42-1280.png) |
| 43 · Print Labour ID Cards | Record | [360 px](fresh-ui/21-hr/050-43-360.png) · [390 px](fresh-ui/21-hr/050-43-390.png) · [1280 px](fresh-ui/21-hr/050-43-1280.png) |
| 44 · My HR | Dashboard | [360 px](fresh-ui/21-hr/050-44-360.png) · [390 px](fresh-ui/21-hr/050-44-390.png) · [1280 px](fresh-ui/21-hr/050-44-1280.png) |
| 45 · My Attendance | Board or matrix | [360 px](fresh-ui/21-hr/050-45-360.png) · [390 px](fresh-ui/21-hr/050-45-390.png) · [1280 px](fresh-ui/21-hr/050-45-1280.png) |
| 46 · Profile Change Request | Form | [360 px](fresh-ui/21-hr/050-46-360.png) · [390 px](fresh-ui/21-hr/050-46-390.png) · [1280 px](fresh-ui/21-hr/050-46-1280.png) |
| 47 · Letter Request | Form | [360 px](fresh-ui/21-hr/050-47-360.png) · [390 px](fresh-ui/21-hr/050-47-390.png) · [1280 px](fresh-ui/21-hr/050-47-1280.png) |
| 48 · My Team | List | [360 px](fresh-ui/21-hr/050-48-360.png) · [390 px](fresh-ui/21-hr/050-48-390.png) · [1280 px](fresh-ui/21-hr/050-48-1280.png) |
| 49 · Training Calendar | Board or matrix | [360 px](fresh-ui/21-hr/050-49-360.png) · [390 px](fresh-ui/21-hr/050-49-390.png) · [1280 px](fresh-ui/21-hr/050-49-1280.png) |
| 50 · Training Session | Record | [360 px](fresh-ui/21-hr/050-50-360.png) · [390 px](fresh-ui/21-hr/050-50-390.png) · [1280 px](fresh-ui/21-hr/050-50-1280.png) |
| 51 · Certifications & Licences | List | [360 px](fresh-ui/21-hr/050-51-360.png) · [390 px](fresh-ui/21-hr/050-51-390.png) · [1280 px](fresh-ui/21-hr/050-51-1280.png) |
| 52 · Skill Matrix | Board or matrix | [360 px](fresh-ui/21-hr/050-52-360.png) · [390 px](fresh-ui/21-hr/050-52-390.png) · [1280 px](fresh-ui/21-hr/050-52-1280.png) |
| 53 · Mandatory Training Compliance | Board or matrix | [360 px](fresh-ui/21-hr/050-53-360.png) · [390 px](fresh-ui/21-hr/050-53-390.png) · [1280 px](fresh-ui/21-hr/050-53-1280.png) |
| 54 · My Training | List | [360 px](fresh-ui/21-hr/050-54-360.png) · [390 px](fresh-ui/21-hr/050-54-390.png) · [1280 px](fresh-ui/21-hr/050-54-1280.png) |
| 55 · Training Set-up | Settings | [360 px](fresh-ui/21-hr/050-55-360.png) · [390 px](fresh-ui/21-hr/050-55-390.png) · [1280 px](fresh-ui/21-hr/050-55-1280.png) |
| 56 · My Performance | Dashboard | [360 px](fresh-ui/21-hr/050-56-360.png) · [390 px](fresh-ui/21-hr/050-56-390.png) · [1280 px](fresh-ui/21-hr/050-56-1280.png) |
| 57 · Team Performance | List | [360 px](fresh-ui/21-hr/050-57-360.png) · [390 px](fresh-ui/21-hr/050-57-390.png) · [1280 px](fresh-ui/21-hr/050-57-1280.png) |
| 58 · Goal Setting | Form | [360 px](fresh-ui/21-hr/050-58-360.png) · [390 px](fresh-ui/21-hr/050-58-390.png) · [1280 px](fresh-ui/21-hr/050-58-1280.png) |
| 59 · Appraisal Review | Record | [360 px](fresh-ui/21-hr/050-59-360.png) · [390 px](fresh-ui/21-hr/050-59-390.png) · [1280 px](fresh-ui/21-hr/050-59-1280.png) |
| 60 · Appraisal Reviews | List | [360 px](fresh-ui/21-hr/050-60-360.png) · [390 px](fresh-ui/21-hr/050-60-390.png) · [1280 px](fresh-ui/21-hr/050-60-1280.png) |
| 61 · Feedback & One-to-One | List | [360 px](fresh-ui/21-hr/050-61-360.png) · [390 px](fresh-ui/21-hr/050-61-390.png) · [1280 px](fresh-ui/21-hr/050-61-1280.png) |
| 62 · KPI Library & Cycles | Settings | [360 px](fresh-ui/21-hr/050-62-360.png) · [390 px](fresh-ui/21-hr/050-62-390.png) · [1280 px](fresh-ui/21-hr/050-62-1280.png) |
| 63 · My Claims & Advances | List | [360 px](fresh-ui/21-hr/050-63-360.png) · [390 px](fresh-ui/21-hr/050-63-390.png) · [1280 px](fresh-ui/21-hr/050-63-1280.png) |
| 64 · New Expense Claim | Form | [360 px](fresh-ui/21-hr/050-64-360.png) · [390 px](fresh-ui/21-hr/050-64-390.png) · [1280 px](fresh-ui/21-hr/050-64-1280.png) |
| 65 · Travel Request | Form | [360 px](fresh-ui/21-hr/050-65-360.png) · [390 px](fresh-ui/21-hr/050-65-390.png) · [1280 px](fresh-ui/21-hr/050-65-1280.png) |
| 66 · Advance Request | Form | [360 px](fresh-ui/21-hr/050-66-360.png) · [390 px](fresh-ui/21-hr/050-66-390.png) · [1280 px](fresh-ui/21-hr/050-66-1280.png) |
| 67 · Claim Approvals | List | [360 px](fresh-ui/21-hr/050-67-360.png) · [390 px](fresh-ui/21-hr/050-67-390.png) · [1280 px](fresh-ui/21-hr/050-67-1280.png) |
| 68 · Expense Analysis | Dashboard | [360 px](fresh-ui/21-hr/050-68-360.png) · [390 px](fresh-ui/21-hr/050-68-390.png) · [1280 px](fresh-ui/21-hr/050-68-1280.png) |
| 69 · Expense Policies | Settings | [360 px](fresh-ui/21-hr/050-69-360.png) · [390 px](fresh-ui/21-hr/050-69-390.png) · [1280 px](fresh-ui/21-hr/050-69-1280.png) |
| 70 · Resignation | Form | [360 px](fresh-ui/21-hr/050-70-360.png) · [390 px](fresh-ui/21-hr/050-70-390.png) · [1280 px](fresh-ui/21-hr/050-70-1280.png) |
| 71 · Separations | List | [360 px](fresh-ui/21-hr/050-71-360.png) · [390 px](fresh-ui/21-hr/050-71-390.png) · [1280 px](fresh-ui/21-hr/050-71-1280.png) |
| 72 · Separation | Record | [360 px](fresh-ui/21-hr/050-72-360.png) · [390 px](fresh-ui/21-hr/050-72-390.png) · [1280 px](fresh-ui/21-hr/050-72-1280.png) |
| 73 · My Clearance Items | List | [360 px](fresh-ui/21-hr/050-73-360.png) · [390 px](fresh-ui/21-hr/050-73-390.png) · [1280 px](fresh-ui/21-hr/050-73-1280.png) |
| 74 · Grievances | List | [360 px](fresh-ui/21-hr/050-74-360.png) · [390 px](fresh-ui/21-hr/050-74-390.png) · [1280 px](fresh-ui/21-hr/050-74-1280.png) |
| 75 · Raise Grievance | Form | [360 px](fresh-ui/21-hr/050-75-360.png) · [390 px](fresh-ui/21-hr/050-75-390.png) · [1280 px](fresh-ui/21-hr/050-75-1280.png) |
| 76 · Grievance | Record | [360 px](fresh-ui/21-hr/050-76-360.png) · [390 px](fresh-ui/21-hr/050-76-390.png) · [1280 px](fresh-ui/21-hr/050-76-1280.png) |
| 77 · Disciplinary Cases | List | [360 px](fresh-ui/21-hr/050-77-360.png) · [390 px](fresh-ui/21-hr/050-77-390.png) · [1280 px](fresh-ui/21-hr/050-77-1280.png) |
| 78 · My Disciplinary Cases | List | [360 px](fresh-ui/21-hr/050-78-360.png) · [390 px](fresh-ui/21-hr/050-78-390.png) · [1280 px](fresh-ui/21-hr/050-78-1280.png) |

Visual approval: covered by the owner’s standing approval for queued tasks
