# 039 · Staff and HR · Daily attendance and leave, pages 25–30

## Database and API

| Object | Change |
|---|---|
| `migrations/20261219200000_hr_requests.up.sql` | Creates the request and period event tables, constraints and indexes. |
| `migrations/20261219200000_hr_requests.down.sql` | Removes the new tables on rollback. Export them first. Existing workflows, HR work and daily marks survive. |
| `hr_requests` | Stores versioned drafts, corrected times, overtime in integer thousandths of an hour, leave dates, reasons, numbers and creation keys. |
| `hr_period_events` | Stores each project month lock and reopening with its author, version and retry key. |
| `hr_attendance` | Final approval of a correction sets the corresponding daily mark within the workflow transaction. The original punches stay intact. |
| `hr_work` | Submitted leave uses the existing leave register. Older leave records remain visible without copying them. |
| `GET /api/v1/hr/daily` | Page 25 reads dated marks, entry and exit times, approved corrections, leave and overtime. |
| `GET /api/v1/hr/regularisation` | Lists regularisation requests, permitted projects and employee choices for page 26. |
| `GET /api/v1/hr/regularisation/:id` | Reads a scoped record with workflow state and version. |
| `POST /api/v1/hr/regularisation` | Creates a numbered regularisation draft with replay protection. |
| `PUT /api/v1/hr/regularisation/:id` | Updates a draft after checking the version and period. |
| `POST /api/v1/hr/regularisation/:id/submit` | Checks for overlapping requests and starts manager and HR review. |
| `GET /api/v1/hr/overtime` | Lists overtime requests, permitted projects and employee choices for page 27. |
| `GET /api/v1/hr/overtime/:id` | Reads a scoped record with workflow state and version. |
| `POST /api/v1/hr/overtime` | Creates a numbered overtime draft with replay protection. |
| `PUT /api/v1/hr/overtime/:id` | Updates a draft after checking the version and period. |
| `POST /api/v1/hr/overtime/:id/submit` | Checks for overlapping requests and starts manager and HR review. |
| `GET /api/v1/hr/leave` | Lists leave requests, permitted projects and employee choices for page 30. |
| `GET /api/v1/hr/leave/:id` | Reads a scoped record with workflow state and version. |
| `POST /api/v1/hr/leave` | Creates a numbered leave draft with replay protection. |
| `PUT /api/v1/hr/leave/:id` | Updates a draft after checking the version and period. |
| `POST /api/v1/hr/leave/:id/submit` | Adds the leave to HR work and starts the shared review. |
| `GET /api/v1/hr/approvals` | Page 28 returns attendance requests with stage, status and document links. |
| `GET /api/v1/hr/periods` | Page 29 reads the month, recorded marks, missing exits, pending requests and lock state per project. |
| `POST /api/v1/hr/periods` | Confirms a versioned lock or reopening. A lock requires recorded attendance and no outstanding missing exits or submitted or returned requests. |
| `POST /api/v1/hr/punch` | Enforces the lock for individual punches. |
| `POST /api/v1/hr/crew-punch` | Enforces the lock on the crew work day. |
| `POST /api/v1/hr/kiosk` | Enforces the lock even when entering historical events. |
| `GET /api/v1/workflow/protocol` | The shared approval component reads the review chain and history. |
| `POST /api/v1/workflow/tasks/:id/act` | Eligible reviewers approve, return or reject. |
| `POST /api/v1/workflow/instances/:id/resubmit` | The maker can resubmit a returned request. |
| `POST /api/v1/workflow/instances/:id/withdraw` | The maker can withdraw before review under the existing protocol. |

The six registered pages use the existing `ff.hr.p0701` gate. Pages 25–29 use `att.register.view` and page 30 uses `hr.employee.view`. The service checks company, project and permissions. Changes require `hr.attendance.manage`. Issuing ATT and LEV numbers and changing period locks also require `hr.employee.create`. No permission or feature key was added.

## Server verification

All 11 HR route tests passed. These include 200 field checks and 403 denials for every new route, invalid dates and quantities, employee scope, key replay and conflicts, stale versions, draft edits, manager and HR review, return, resubmission, withdrawal, final attendance effects, lock enforcement across dates, reopening and audit integrity. The targeted HR, seed and foundation run passed 25 tests.

The guarded seed adds a correction, an overtime request and a leave draft to each CLS Infra project. Corrections wait with the project manager. Overtime waits with HR. The fresh isolated database recorded 5,436 changes including audits, then zero on replay. The manager's Lakeview queue now includes one correction, bringing the total from five to six.

## 360 px review

The initial controls met the automated size and width checks. The compact layouts address these additional findings.

| Page | Finding | Shared workdesk pattern |
|---|---|---|
| 25 | The roster did not identify the work day or show punch times. | List with a date selector, search, grouping, pagination and worded statuses. |
| 26 | Separate time rows pushed the action below the viewport. There was no employee selection. | Form with paired correction times, project staff and linked records. |
| 27 | Local drafts lacked a staff link and review status. | Form with fractional hours, a reason and saved requests. |
| 28 | A static record and repeated detail crowded the first viewport. | List with numbered cards opening a record and the shared approval protocol. |
| 29 | Two sample month labels provided no way to investigate or change a lock. | Settings with a month picker, project counts and confirmed actions. |
| 30 | A long local form put the actions below the fold and lost the approval trail. | Form with dates, employee, editable draft and review history. |

## Files

| File | Change |
|---|---|
| `src/server/modules/hr/requests.js` | Handles scoped drafts, numbering, submissions, lock decisions and final corrections. |
| `src/server/modules/hr/periods.js` | Shares period checks and approved work across attendance and leave. |
| `src/server/modules/hr/punches.js` | Adds daily reads, resolves corrected anomalies and protects locked periods. |
| `src/server/modules/hr/routes.js` | Dispatches the request and period routes. |
| `src/server/modules/hr/index.js` | Registers the tables and workflow ownership. |
| `src/server/platform/workflow/service.js` | Invokes the owning module's optional decision handler within the existing transaction. |
| `seeds/demo/two-projects.js` | Creates both projects' requests and independent review stages via services. |
| `src/client/modules/hr/HrPage.jsx` | Enables authenticated pages through 30. |
| `src/client/modules/hr/StaffPages.jsx` | Handles API selection, filters, skeletons, errors, retry and paging. |
| `src/client/modules/hr/PunchPages.jsx` | Extends the register with dated daily details. |
| `src/client/modules/hr/RequestPages.jsx` | Renders request forms, lists, records, review actions and lock settings. |
| `src/client/modules/hr/Directory.jsx` | Removes the obsolete daily roster branch. |
| `src/client/modules/hr/catalog.js` | Removes local drafts and samples for these pages and links related screens. |
| `src/client/modules/hr/home/labels.js` | Adds Telugu labels, actions, errors and states. |
| `src/client/modules/hr/hr.css` | Keeps controls and cards within the compact responsive layout. |
| `tests/hr-routes.test.js` | Exercises new routes, workflows and locks. |
| `tests/demo-two-projects.test.js` | Verifies the additional requests, issued numbers and audits. |
| `tests/foundation-home.test.js` | Checks the added manager task and its document type. |
| `tests/foundation-start.test.js` | Checks migration, health and audit totals. |
| `e2e/hr-pages.spec.js` | Exercises all sizes, history, editing, submission, persistence and lock confirmation. |
| `docs/erp/DB_CHANGES.md` | Records the additive migration and rollback scope. |
| `docs/erp/CLS_FULLSTACK_STATUS.md` | Updates the module and overall totals. |

## Checks and limits

- `npm run migrate` applied the migration. `erp:migration-check` passed 59 tests. `erp:db-lint` checked 82 tables. `erp:db-check` verified integrity, foreign keys, 36 checksums and the company audit chain.
- Permission audit passed with 30 roles and 65 permissions. Lint, typecheck, production build, bundle budget and the full-stack smoke and audit walk passed.
- `npm test` passed all 117 unit tests and 186 browser tests including compact layout and shell visuals after the manager queue expectation was updated. `npm run erp:route-check` passed 93 tests. `npx playwright test e2e/hr-pages.spec.js` passed 42 tests.
- All six signed-in pages passed normal and XL checks at 360, 390, 768 and 1280 px. The tests found no sideways scrolling, clipped controls, targets below 44 px or console errors. Telugu passed at 360 px. All 30 screenshot links and dimensions were verified. `git diff --check` passed.
- The design ZIP was unavailable. Review used the written brief and the compact workdesk. Shared breadcrumbs and stored names retain their existing language.
- The daily register opens on the latest available work day. Leave duration counts inclusive calendar days. Payroll calculation, entitlement balances and the screens after page 30 are outside this prompt.
- The protocol excludes the submitter from approving their own request. The demo uses payroll as submitter and the manager and HR as reviewers. A submission from the sole demo HR manager needs another eligible HR reviewer to finish.

## Screenshots

| Page | 360 × 740 | 390 × 844 | 768 × 1024 | 1280 × 800 | Telugu 360 |
|---|---|---|---|---|---|
| Daily Attendance | [360](fresh-ui/039/daily-360.png) | [390](fresh-ui/039/daily-390.png) | [768](fresh-ui/039/daily-768.png) | [1280](fresh-ui/039/daily-1280.png) | [Telugu](fresh-ui/039/telugu-25.png) |
| Regularisation Request | [360](fresh-ui/039/regularisation-360.png) | [390](fresh-ui/039/regularisation-390.png) | [768](fresh-ui/039/regularisation-768.png) | [1280](fresh-ui/039/regularisation-1280.png) | [Telugu](fresh-ui/039/telugu-26.png) |
| Overtime Request | [360](fresh-ui/039/overtime-360.png) | [390](fresh-ui/039/overtime-390.png) | [768](fresh-ui/039/overtime-768.png) | [1280](fresh-ui/039/overtime-1280.png) | [Telugu](fresh-ui/039/telugu-27.png) |
| Attendance Approvals | [360](fresh-ui/039/approvals-360.png) | [390](fresh-ui/039/approvals-390.png) | [768](fresh-ui/039/approvals-768.png) | [1280](fresh-ui/039/approvals-1280.png) | [Telugu](fresh-ui/039/telugu-28.png) |
| Period Lock | [360](fresh-ui/039/period-360.png) | [390](fresh-ui/039/period-390.png) | [768](fresh-ui/039/period-768.png) | [1280](fresh-ui/039/period-1280.png) | [Telugu](fresh-ui/039/telugu-29.png) |
| Apply Leave | [360](fresh-ui/039/leave-360.png) | [390](fresh-ui/039/leave-390.png) | [768](fresh-ui/039/leave-768.png) | [1280](fresh-ui/039/leave-1280.png) | [Telugu](fresh-ui/039/telugu-30.png) |

Visual approval: approved by the owner
