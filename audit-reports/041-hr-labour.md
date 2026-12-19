# 041 · Staff and HR · Workers, contractors and wages, pages 37–42

## Database and API

| Object | Change |
|---|---|
| `migrations/20261219220000_hr_wages.up.sql` | Adds the project wage table, a project index and a unique creation key per company and actor. |
| `migrations/20261219220000_hr_wages.down.sql` | Removes only the wage table on rollback. Export wage rows first. Workflow history survives. |
| `hr_wages` | Stores trade, skill, effective date, daily rate and minimum in integer paise, plus version, request and audit fields. A database constraint enforces the minimum. |
| `hr_people` | Reuses the personnel register for own and subcontract workers, trade, contractor assignment and ID proof. New workers use the existing EMP numbering series. |
| `hr_employee_profiles` | Reuses joining date, document status and creation keys for workers. |
| `hr_expiries` | Reuses contractor licence rows for the register, dashboard and renewal dates. Older IDs travel as URL-safe strings. |
| `GET /api/v1/hr/workers` | Page 37 lists scoped workers with trade, proof state, contractor, search, grouping and pagination. |
| `GET /api/v1/hr/workers/options` | Page 38 loads permitted projects, edit rights and project-specific contractors. |
| `POST /api/v1/hr/workers` | Page 38 creates a numbered worker and profile in one transaction. A repeated creation key returns the original record. |
| `GET /api/v1/hr/workers/:id` | Page 39 reads the selected worker or first accessible worker with document states, alerts and authorised previews. |
| `PUT /api/v1/hr/workers/:id` | Page 39 checks the version and updates worker details and joining date. Staff codes are excluded. |
| `GET /api/v1/hr/contractors` | Page 40 reads licence status, assigned headcount and missing ID counts per project. |
| `POST /api/v1/hr/contractors` | Page 40 adds a contractor with a CLRA licence expiry and protects against duplicate submissions. |
| `GET /api/v1/hr/contractors/:id` | Page 41 opens a scoped compliance record with its assessment date. |
| `PUT /api/v1/hr/contractors/:id` | Page 41 updates the licence expiry after a version check. |
| `GET /api/v1/hr/wages` | Page 42 lists or selects effective-dated wage records with workflow status and the difference above minimum. |
| `POST /api/v1/hr/wages` | Creates a draft with a retry key. Rejects fractional paise, rates below minimum and conflicting trade, skill and date combinations. |
| `PUT /api/v1/hr/wages/:id` | Edits a versioned draft. Submitted rates are locked. |
| `POST /api/v1/hr/wages/:id/submit` | Sends a wage record through the existing HR approval chain as HR_WAGE. |
| `GET /api/v1/hr/home` | Includes the licence identifier so an expiry alert opens the selected contractor. |

### Shared services used by pages 39 and 42

| Endpoint | Purpose |
|---|---|
| `POST /api/v1/core/files/uploads` | Starts an authorised proof upload. |
| `PUT /api/v1/core/files/uploads/:id` | Sends each file chunk at the expected offset. |
| `POST /api/v1/core/files/uploads/:id/complete` | Completes the upload. |
| `POST /api/v1/core/record-files` | Links proof and changes a missing document to Pending in the same transaction. |
| `GET /api/v1/core/files/:id/download` | Serves the authorised preview through its signed link. |
| `GET /api/v1/workflow/protocol` | Reads wage review stages and history. |
| `POST /api/v1/workflow/tasks/:id/act` | Records an eligible reviewer's approval, return with a comment or rejection. |
| `POST /api/v1/workflow/instances/:id/resubmit` | Lets the maker start another cycle after return. |
| `POST /api/v1/workflow/instances/:id/withdraw` | Lets the maker withdraw where allowed. |

The six existing navigation entries use `hr.worker.view` and `ff.hr.p0701`. The flag is on for development, test and the CLS Infra demo. Worker creation and editing require `hr.employee.create` in the project. The new `hr.labour.manage` permission allows HR managers and payroll to manage licences and wage rates. Worker proofs require the corresponding file permissions. Services check company and project access, validate inputs and audit writes. Wage decisions use shared workflow history and events.

### Server tests

All 17 HR route tests passed. The tests exercise the 13 new endpoints with allowed data, HTTP 403 for a site engineer, HTTP 422 for malformed requests and HTTP 403 outside project scope. They also cover staff exclusion, contractor membership, missing ID counts, retry keys, stale edits, rate validation, mandatory return remarks, resubmission, independent manager and HR approval, and audit integrity.

## Initial phone review and changes

All six original routes opened at 360 px. The initial check found no horizontal scroll or controls below 44 px. The main issues were local records, crowded checklists and missing actions. The common layout uses the compact workdesk list, opening forms and records as needed.

| Page | Initial problem | Current pattern |
|---|---|---|
| 37 · /labour/workers | Four proof controls per row crowded the register. | Searchable list with ID status, trade grouping, missing-ID filter and a registration action. |
| 38 · /labour/workers/new | The local form lacked category and contractor assignment. | Single-column form with a project-specific subcontractor picker. |
| 39 · /labour/workers/worker | Empty grade and level fields took space above the documents. | Record with worker details, edit action, proof checklist and previews. |
| 40 · /labour/contractors | Fixed examples duplicated the selected contractor. | Compact rows show licence dates, status and worker counts. |
| 41 · /labour/contractors/contractor | A static expiry summary offered no renewal action. | Compliance record with an assessment date, missing IDs, linked workers and licence update. |
| 42 · /labour/wages | Sample rates lacked minimums and review history. | Settings cards compare daily rates and minimums and open draft editing or the approval protocol. |

## Files changed

| File | Change |
|---|---|
| `src/server/modules/hr/routes.js` | Registers worker, contractor and wage endpoints. |
| `src/server/modules/hr/staff.js` | Extends personnel reads and transactional writes to workers. |
| `src/server/modules/hr/validators.js` | Validates names, trades, categories, joining dates and subcontractor selection. |
| `src/server/modules/hr/repository.js` | Shares contractor identifiers, worker proof access and assignment data. |
| `src/server/modules/hr/labour.js` | Calculates licence status and workforce counts, handles renewals and enforces wage rules. |
| `src/server/modules/hr/index.js` | Registers wage storage and review access and provisions worker profiles. |
| `src/server/modules/hr/home.js` | Returns the specific licence key for an alert. |
| `seeds/demo/hr.js` | Associates subcontract crews with both contractors and supplies the Lakeview licence. |
| `seeds/demo/two-projects.js` | Creates and approves two example daily rates through the service. |
| `src/client/modules/hr/HrPage.jsx` | Opens pages 37–42 in the authenticated HR workspace. |
| `src/client/modules/hr/StaffPages.jsx` | Connects data, filters, loading, retry, pagination and save handling. |
| `src/client/modules/hr/Directory.jsx` | Removes the superseded device-only worker registration form. |
| `src/client/modules/hr/Employees.jsx` | Reuses the personnel list and proof sheet for workers. |
| `src/client/modules/hr/Labour.jsx` | Implements worker registration, licence management and wage review. |
| `src/client/modules/hr/catalog.js` | Removes fixed examples and updates related page links. |
| `src/client/modules/hr/home/HrHomePage.jsx` | Links expiry alerts to the selected licence. |
| `src/client/modules/hr/home/labels.js` | Adds Telugu labels, feedback and the demo wage notice. |
| `src/client/modules/hr/hr.css` | Sizes forms and facts for small screens with shared spacing. |
| `tests/hr-routes.test.js` | Verifies permissions, validation, data and review outcomes. |
| `tests/demo-two-projects.test.js` | Verifies seeded profiles, licences, wages and replay. |
| `tests/foundation-start.test.js` | Updates migration and audit counts. |
| `e2e/hr-pages.spec.js` | Adds everySize and real worker, dashboard, contractor and wage interactions. |
| `docs/erp/PERMISSION_BASELINE.json` | Registers the labour management grant for HRMGR and PAY. |
| `docs/erp/DB_CHANGES.md` | Records the migration and rollback scope. |
| `docs/erp/CLS_FULLSTACK_STATUS.md` | Updates the page, table and route inventory. |

## Checks

- `npm run migrate` applied the new migration. On a fresh isolated database, `npm run seed:demo` wrote 7,025 rows including audit, then 0 on replay.
- `npm run erp:migration-check` passed 59 tests. `npm run erp:db-lint` checked 86 tables. `npm run erp:db-check` verified integrity, foreign keys, 38 checksums and the company audit chain. `npm run erp:permission-audit` passed with 30 roles and 66 permissions.
- `npm run lint`, `npm run typecheck`, `npm run build`, `npm run erp:bundle-budget`, `node scripts/fullstack_smoke.mjs` and `git diff --check` passed. The build emitted dependency module directive warnings.
- `npm test` passed 122 unit tests and 198 browser tests including the compact layout and shell visuals. After adding a route validation test and separating the labour permission, `npm run test:unit` passed all 123 tests. `npm run erp:route-check` passed 99 tests. `npx playwright test e2e/hr-pages.spec.js` passed 54 tests with screenshot capture enabled.
- The six pages passed normal and XL checks at 360, 390, 768 and 1280 px. The checks detected no horizontal overflow, clipped controls, targets smaller than 44 px or console errors. Telugu passed at 360 px. All 30 screenshot paths and dimensions were verified.
- An isolated Chromium session confirmed that a new contractor and an uploaded worker proof persisted after reload. The proof showed Pending. A rate below the entered minimum produced a validation error.

## Assumptions and limits

- The reference ZIP was unavailable. Review used the written brief and existing compact layout. The shared shell and stored data retain their existing language.
- The demo includes 446 workers across LVR-A and NH44-B. Its example daily minimums of ₹850 for a mason and ₹600 for a helper require verification against applicable wage notifications before operational use. The service compares the rate to the entered minimum. It does not fetch statutory schedules.
- Licence status uses the latest project attendance date, falling back to today. Expiring means within 30 days, consistent with the HR dashboard. Compliance covers CLRA expiry and ID proof counts. It is not a legal certification.
- Wage review uses the existing project manager and HR chain. Payroll can submit for both reviewers in the demo. A maker cannot approve their own submission.
- Demo seeding and browser writes used isolated databases. The workspace database received the migration only.

## Screenshots

| Page | 360 × 740 | 390 × 844 | 768 × 1024 | 1280 × 800 | Telugu 360 |
|---|---|---|---|---|---|
| Workers Register | [360](fresh-ui/041/workers-360.png) | [390](fresh-ui/041/workers-390.png) | [768](fresh-ui/041/workers-768.png) | [1280](fresh-ui/041/workers-1280.png) | [Telugu](fresh-ui/041/telugu-37.png) |
| Register Worker | [360](fresh-ui/041/register-360.png) | [390](fresh-ui/041/register-390.png) | [768](fresh-ui/041/register-768.png) | [1280](fresh-ui/041/register-1280.png) | [Telugu](fresh-ui/041/telugu-38.png) |
| Worker | [360](fresh-ui/041/worker-360.png) | [390](fresh-ui/041/worker-390.png) | [768](fresh-ui/041/worker-768.png) | [1280](fresh-ui/041/worker-1280.png) | [Telugu](fresh-ui/041/telugu-39.png) |
| Labour Contractors | [360](fresh-ui/041/contractors-360.png) | [390](fresh-ui/041/contractors-390.png) | [768](fresh-ui/041/contractors-768.png) | [1280](fresh-ui/041/contractors-1280.png) | [Telugu](fresh-ui/041/telugu-40.png) |
| Contractor compliance | [360](fresh-ui/041/compliance-360.png) | [390](fresh-ui/041/compliance-390.png) | [768](fresh-ui/041/compliance-768.png) | [1280](fresh-ui/041/compliance-1280.png) | [Telugu](fresh-ui/041/telugu-41.png) |
| Wage Rates & Minimum Wages | [360](fresh-ui/041/wages-360.png) | [390](fresh-ui/041/wages-390.png) | [768](fresh-ui/041/wages-768.png) | [1280](fresh-ui/041/wages-1280.png) | [Telugu](fresh-ui/041/telugu-42.png) |

Visual approval: approved by the owner
