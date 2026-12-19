# 035 · Staff and HR pages 1–6

## Database and API

| Object | Change |
|---|---|
| `migrations/20261219160000_hr_staff.up.sql` | Adds two extension tables with foreign keys, audit fields, versions and unique creation keys scoped to company and creator. |
| `migrations/20261219160000_hr_staff.down.sql` | Removes only those extensions. Export the two tables before rollback. |
| `hr_employee_profiles` | Adds joining date and address, photo and bank proof states for staff. |
| `hr_requisitions` | Adds whole positions stored in thousandths, urgency and justification to hiring work. |
| `hr_people` | Reuses the roster, staff designation and ID proof state for employee create and edit. |
| `hr_work` | Reuses the numbered work record and owner for hiring and approval. |
| `GET /api/v1/hr/overview` | Returns permitted attendance, staffing and document counts by project. |
| `GET /api/v1/hr/workforce` | Returns a searchable roster with workers included according to access. |
| `GET /api/v1/hr/employees` | Returns paginated staff, designation filters, checklist states and totals. |
| `GET /api/v1/hr/employees/options` | Lists eligible projects and designations for the creation form. |
| `GET /api/v1/hr/employees/:id` | Returns one scoped record, expiries and permitted proof previews. The direct navigation entry uses first. |
| `POST /api/v1/hr/employees` | Validates input, issues an employee number and saves a profile. |
| `PUT /api/v1/hr/employees/:id` | Updates a staff record at its expected version. |
| `GET /api/v1/hr/requisitions` | Returns hiring rows, owners, filter counts and project totals. |
| `GET /api/v1/hr/requisitions/:id` | Loads the selected request and protocol reference. |
| `POST /api/v1/hr/requisitions` | Creates a numbered hiring draft with a project staff owner. |
| `PUT /api/v1/hr/requisitions/:id` | Edits a draft and rejects stale or submitted records. |
| `POST /api/v1/hr/requisitions/:id/submit` | Starts the existing HR_WORK Manager → HR protocol with retry protection. |
| `GET /api/v1/hr/register` | Joins hiring details and exposes the active review step. |
| `GET /api/v1/hr/home` | Keeps urgent hiring on the dashboard. The register includes both urgent and routine requests. |

The existing file upload, record attachment and preview endpoints serve employee proofs. The record resolver checks project, feature and access rights. Attaching a missing proof changes its state to Pending in the same audited transaction. Workflow protocol and task decisions use the shared workflow service. Staff creation has no separate approval chain.

All six paths were already registered with ff.hr.p0701. The service checks hr.employee.view for reads and hr.employee.create for form options and writes, including hiring drafts. Worker, attendance and file operations also check their respective permissions. No new permission keys or flags were needed.

## Server tests

All four tests in `tests/hr-routes.test.js` passed. They exercise all 12 new handlers as an allowed user and a denied user (403), check scope and disabled access, reject malformed values (422) and stale edits (409), replay creation and submission, and verify the audit chain. A manager advanced a new request to HR. A manager and a separate HR reviewer approved the seeded Lakeview request through the final step.

All eight demo and HR home tests passed. Both projects retain their original attendance figures. Lakeview has 322 people and 305 present, NH-44 has 176 and 169. The directory contains 52 staff. Lakeview has a routine two-position request and NH-44 an urgent one-position request.

## Phone review and page patterns

At 360 px the earlier screens fit horizontally and controls met 44 px. The page picker and demo notice used much of the first screen. The picker now follows the content on phones and stays in the heading at wider sizes.

| Page | Pattern | Before and after |
|---|---|---|
| HR Overview | Board | A sample attendance entry appeared as waiting work. Project cards now show the attendance date, counts and drill-downs. |
| Workforce Dashboard | List | The browser roster lacked reliable project totals. Search and paging now use scoped people and project names. |
| Employee Directory | List | Stacked controls pushed the first checklist below the phone bar. Search and sort share a row and the first checklist fits. |
| Employee 360 | Record | Expiry information ran into the checklist. Labelled facts, proof states, expiry dates and signed previews now share one record. |
| New Employee | Form | The local save action fell below the fold. The server-backed form keeps Save and Cancel together. |
| Manpower Requisitions | List | Sample references obscured actual requests. The register groups records by project with status words, counts and a linked detail. |

## Changed files for 035

| File | Change |
|---|---|
| `src/server/modules/hr/index.js` | Mounts staff routes and registers profile, hiring and file handling. |
| `src/server/modules/hr/routes.js` | Registers the 12 protected API handlers. |
| `src/server/modules/hr/staff.js` | Applies scope and permissions, queries lists, saves records and submits requests. |
| `src/server/modules/hr/validators.js` | Validates filters, dates, versions, positions and request keys. |
| `src/server/modules/hr/repository.js` | Handles profile and hiring persistence, proof changes and audits. |
| `src/server/modules/hr/register.js` | Reads hiring and review fields alongside work. |
| `src/server/modules/hr/home.js` | Limits dashboard hiring to urgent requests. |
| `src/server/modules/core/files/service.js` | Invokes the record-specific attachment callback inside the transaction. |
| `seeds/demo/hr.js` | Supplies staff proof states and two project hiring examples. |
| `scripts/permission-audit.mjs` | Checks the declarations against registered paths and the permission baseline. |
| `src/client/platform/shell/AppShell.jsx` | Passes signed-in identity to the HR pages. |
| `src/client/modules/hr/HrPage.jsx` | Routes signed-in staff screens to the API and retains the page picker. |
| `src/client/modules/hr/StaffPages.jsx` | Handles navigation, search, paging, loading, empty states, errors and the overview board. |
| `src/client/modules/hr/Employees.jsx` | Implements roster, directory, record, proof upload and employee form. |
| `src/client/modules/hr/Requisitions.jsx` | Connects the register and its linked draft, detail and approval controls. |
| `src/client/modules/hr/Directory.jsx` | Shares the proof checklist and leaves the separate worker flow in place. |
| `src/client/modules/hr/people.js` | Groups staff by the resolved designation. |
| `src/client/modules/hr/catalog.js` | Removes superseded sample rows and local draft definitions. |
| `src/client/modules/hr/home/labels.js` | Adds Telugu page, field, status and action labels. |
| `src/client/modules/hr/hr.css` | Adapts grids, wrapping, picker placement and touch controls. |
| `tests/hr-routes.test.js` | Covers API access, scoped data, saves, retries and review. |
| `tests/demo-two-projects.test.js` | Checks the expanded demo fixture and replay. |
| `tests/foundation-start.test.js` | Updates schema and audit expectations. |
| `tests/foundation-home.test.js` | Checks the additional manager task. |
| `e2e/hr-pages.spec.js` | Exercises all six signed-in screens and checks employee and proof persistence. |
| `e2e/two-projects-fixture.js` | Isolates uploads from static files and cleans them up after each fixture. |
| `docs/erp/DB_CHANGES.md` | Records the migration and rollback guidance. |
| `docs/erp/CLS_FULLSTACK_STATUS.md` | Updates module counts and links to this review. |

## Check results

- `npm run migrate` applied the new migration. `npm run erp:migration-check` passed 59 tests.
- A fresh demo database recorded 5,106 writes including audit on the first seed and zero on the second. `npm run erp:db-check` verified integrity, foreign keys, 31 checksums and the company audit chain.
- `npm run erp:db-lint` checked 74 tables. `npm run erp:permission-audit`, lint, typecheck, production build and bundle budget passed.
- An isolated signed-in browser saved a hiring draft, changed it to three positions, submitted it and verified the Manager step after reload. The employee test uploaded a sample image and checked its Pending status after reload.
- A separate Telugu session passed normal and XL control and overflow checks on all six pages at 360 px. Shared breadcrumbs and project context still use English. Person, project and job names retain their stored spelling.
- `node scripts/fullstack_smoke.mjs` passed the API walk and audit-chain check.
- `npm test` passed 110 unit tests and 159 browser tests, including compact layout and shell visual coverage.
- `npm run erp:route-check` passed 81 checks. `npx playwright test e2e/hr-pages.spec.js` passed all 15 cases. The signed-in review at 360, 390, 768 and 1280 px found no horizontal overflow, undersized controls, clipped controls or console errors at normal and XL text sizes.
- After correcting the singular position label, lint, typecheck, build, bundle budget, route checks, dedicated HR browser tests, Telugu review and `git diff --check` passed.

## Screenshots

| Page | 360 px | 390 px | 768 px | 1280 px | Telugu at 360 px |
|---|---|---|---|---|---|
| HR Overview | [360](fresh-ui/035/overview-360.png) | [390](fresh-ui/035/overview-390.png) | [768](fresh-ui/035/overview-768.png) | [1280](fresh-ui/035/overview-1280.png) | [Telugu](fresh-ui/035/telugu-overview-360.png) |
| Workforce Dashboard | [360](fresh-ui/035/workforce-360.png) | [390](fresh-ui/035/workforce-390.png) | [768](fresh-ui/035/workforce-768.png) | [1280](fresh-ui/035/workforce-1280.png) | [Telugu](fresh-ui/035/telugu-workforce-360.png) |
| Employee Directory | [360](fresh-ui/035/directory-360.png) | [390](fresh-ui/035/directory-390.png) | [768](fresh-ui/035/directory-768.png) | [1280](fresh-ui/035/directory-1280.png) | [Telugu](fresh-ui/035/telugu-directory-360.png) |
| Employee 360 | [360](fresh-ui/035/employee-360.png) | [390](fresh-ui/035/employee-390.png) | [768](fresh-ui/035/employee-768.png) | [1280](fresh-ui/035/employee-1280.png) | [Telugu](fresh-ui/035/telugu-employee-360.png) |
| New Employee | [360](fresh-ui/035/new-360.png) | [390](fresh-ui/035/new-390.png) | [768](fresh-ui/035/new-768.png) | [1280](fresh-ui/035/new-1280.png) | [Telugu](fresh-ui/035/telugu-new-360.png) |
| Manpower Requisitions | [360](fresh-ui/035/requisitions-360.png) | [390](fresh-ui/035/requisitions-390.png) | [768](fresh-ui/035/requisitions-768.png) | [1280](fresh-ui/035/requisitions-1280.png) | [Telugu](fresh-ui/035/telugu-requisitions-360.png) |

## Scope and review

The design archive was unavailable. The layouts use the written requirements and the existing compact workdesk. The register opens the linked requisition form and record against the same API. This review covers pages 1–6.

Suresh K is the only HR manager in the demo. The protocol excludes the submitter from approval. A new request he submits needs another eligible HR reviewer after the manager step. The seeded Lakeview request by Swathi G allows both reviews with the existing demo users. No extra rights were granted.

Visual approval: approved by the owner
