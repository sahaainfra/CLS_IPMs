# 037 · Staff and HR · Onboarding and attendance pages 13–18

## Database and API

| Object | Change |
|---|---|
| `migrations/20261219180000_hr_attendance_rules.up.sql` | Creates two tables and indexes with foreign keys, audit columns, versions and domain checks. |
| `migrations/20261219180000_hr_attendance_rules.down.sql` | Removes the new tables on rollback. Export the data before reverting. |
| `hr_onboarding` | Adds site induction and safety kit states to an existing employee by ID. Reads the four proof states directly from the roster and profile. |
| `hr_attendance_rules` | Stores project shifts, policies and dated employee assignments. Minimum hours use integer thousandths. Shift times use 24-hour local time and breaks and grace periods use whole minutes. |
| `GET /api/v1/hr/onboarding` | Page 13 loads scoped employees, their proof and site checks, and the existing onboarding workflow reference. |
| `PUT /api/v1/hr/onboarding/:id` | Page 13 sets the two site checks for one employee using the current version. |
| `GET /api/v1/hr/attendance/shifts` | Pages 14 and 15 read shift summaries and project choices. |
| `GET /api/v1/hr/attendance/shifts/:id` | Page 15 reads a shift, version and approval state. |
| `POST /api/v1/hr/attendance/shifts` | Creates a shift draft with validated start, end and break. |
| `PUT /api/v1/hr/attendance/shifts/:id` | Updates an unsubmitted shift. |
| `POST /api/v1/hr/attendance/shifts/:id/submit` | Requests independent manager and HR review. |
| `GET /api/v1/hr/attendance/policies` | Pages 16 and 17 read policy summaries and projects. |
| `GET /api/v1/hr/attendance/policies/:id` | Page 17 reads one policy, version and review details. |
| `POST /api/v1/hr/attendance/policies` | Creates a policy draft with grace minutes and minimum hours. |
| `PUT /api/v1/hr/attendance/policies/:id` | Edits a versioned policy draft. |
| `POST /api/v1/hr/attendance/policies/:id/submit` | Starts the policy approval protocol. |
| `GET /api/v1/hr/attendance/assignments` | Page 18 reads assignments, staff and approved policy options for permitted projects. |
| `GET /api/v1/hr/attendance/assignments/:id` | Reads the employee, linked policy, effective date and version. |
| `POST /api/v1/hr/attendance/assignments` | Creates an assignment after checking the project, employee, approved policy and effective date. |
| `PUT /api/v1/hr/attendance/assignments/:id` | Edits a draft with the same checks and rejects conflicts. |
| `POST /api/v1/hr/attendance/assignments/:id/submit` | Starts assignment review. |
| `GET /api/v1/workflow/protocol` | The shared approval component reads current steps and history. |
| `POST /api/v1/workflow/tasks/:id/act` | The existing protocol records eligible reviewers' decisions. |
| `POST /api/v1/workflow/instances/:id/resubmit` | Supports resubmission when the workflow allows it. |
| `POST /api/v1/workflow/instances/:id/withdraw` | Supports withdrawal when the workflow allows it. |

The existing six registry entries use ff.hr.p0701 and hr.employee.view. The service checks company, project, flag and permissions. Site checklist writes use hr.employee.create. I assigned the new hr.attendance.manage permission to HR managers and payroll officers, consistent with their attendance access. The demo uses Swathi G as maker, each project's manager as first reviewer and Suresh K for HR. Since the protocol excludes the maker, drafts submitted by the only demo HR manager need another eligible HR reviewer to finish.

HR_ATTENDANCE uses the existing HR_WORK chain and its history, notifications and audit records. Site checks remain separate from proof verification and do not advance the existing onboarding approval. Draft creation keys are scoped to the company and creator. Writes require a key, use transactions and record audits. Repeating the same checklist update preserves its version. Submitted rule records are locked.

## Server verification

All seven tests in `tests/hr-routes.test.js` passed. They include allowed responses and denied requests for all 17 new endpoints. The tests cover malformed values, project boundaries, employee proof states, checklist persistence, overnight shifts, breaks shorter than shifts, minimum hours, unapproved policies, duplicate assignments, stale versions, replay, approval locks and two different reviewers. The final state and company audit chain were verified.

Lakeview has a day shift from 08:00 to 17:00 and Office hours with ten minutes of grace. NH-44 has a night shift from 20:00 to 05:00 the next day and Bridge roster with fifteen minutes of grace. Both use a one-hour break and eight minimum hours. The seed includes one approved assignment per project and site check data for Harish M and Anil B. The checklist reads the complete roster of 52 staff.

## Phone review and patterns

The original six routes fit horizontally with 44 px targets at 360 px. The page picker and demo notice used much of the first screen. The signed-in pages now use the shared workdesk and compact shell.

| Page | Pattern | Finding and change |
|---|---|---|
| 13 · Onboarding Checklist | Record | A sample reference replaced actual proof states. Employee selection now shows four proof states, site checks and the linked review when present. |
| 14 · Shifts | List | The selected sample repeated below its row. Compact shift cards distinguish overnight shifts and show the project. |
| 15 · Shift Editor | Form | Vertically stacked times pushed Save below the first view. Start and end share a row. |
| 16 · Attendance Policies | List | Both active samples counted as completed work. The list now shows actual approval states, hours and grace. |
| 17 · Policy Rules Editor | Form | The local draft notice obscured the main action. The editor saves a server draft and opens the record for review. |
| 18 · Policy Assignment | Form | Free-text employee and policy fields permitted mismatches. The form filters both selectors by project and lists saved assignments. |

## Files changed for 037

| File | Change |
|---|---|
| `src/server/modules/hr/attendance.js` | Declares the attendance endpoints and implements scoped queries, validation, writes and workflow submission. |
| `src/server/modules/hr/routes.js` | Mounts the new handlers with the existing API checks. |
| `src/server/modules/hr/index.js` | Registers both tables and resolves attendance documents for workflow access. |
| `seeds/demo/hr.js` | Defines project-specific shifts, policies, staff and dates. |
| `seeds/demo/two-projects.js` | Creates the records through the services and runs the seeded approvals once. |
| `docs/erp/PERMISSION_BASELINE.json` | Registers attendance management permission. |
| `docs/erp/DB_CHANGES.md` | Records migration and rollback details. |
| `docs/erp/CLS_FULLSTACK_STATUS.md` | Updates table, route and migration totals. |
| `src/client/modules/hr/HrPage.jsx` | Routes pages 13–18 to signed-in data. |
| `src/client/modules/hr/StaffPages.jsx` | Handles resource selection, loading, errors, search and paging. |
| `src/client/modules/hr/AttendancePages.jsx` | Adds checklist, shift, policy and assignment views, editors and approval controls. |
| `src/client/modules/hr/catalog.js` | Removes obsolete samples and browser-only form definitions. |
| `src/client/modules/hr/home/labels.js` | Adds Telugu headings, fields, actions and status labels. |
| `src/client/modules/hr/hr.css` | Sizes checklist controls and pairs shift times on phones. |
| `tests/hr-routes.test.js` | Tests all new endpoints and review cycles. |
| `tests/foundation-start.test.js` | Updates expected migration and audit totals. |
| `e2e/hr-pages.spec.js` | Adds signed-in everySize coverage, project-dependent choices and persistence tests. |

## Checks and review limits

- Migration applied. All 59 migration tests passed. Database lint checked 78 tables. The integrity check verified 34 migration checksums, foreign keys and the audit chain.
- The first demo seed wrote 5,287 rows including audit records. Replay wrote zero.
- Permission audit passed with 30 roles and 65 permissions. Lint, typecheck, build and bundle budget passed.
- The design ZIP was unavailable. The review used the written requirements and existing compact workdesk. Shared breadcrumbs, project names and stored data retain their existing language.
- `npm test` passed 113 unit tests and 171 browser tests including compact layout and shell visuals. The full-stack smoke test and audit walk passed.
- `npm run erp:route-check` passed 87 tests. `npx playwright test e2e/hr-pages.spec.js` passed 27 tests, including changes to a checklist, an overnight shift submitted to the manager, a policy draft and an assignment verified after reload.
- All six pages passed normal and XL checks at 360, 390, 768 and 1280 px with no horizontal overflow, clipped controls, undersized targets or console errors. The Telugu pages also passed at 360 px. All 30 screenshot files and dimensions were verified. `git diff --check` passed.

## Screenshots

| Page | 360 × 740 | 390 × 844 | 768 × 1024 | 1280 × 800 | Telugu 360 |
|---|---|---|---|---|---|
| Onboarding Checklist | [360](fresh-ui/037/onboarding-360.png) | [390](fresh-ui/037/onboarding-390.png) | [768](fresh-ui/037/onboarding-768.png) | [1280](fresh-ui/037/onboarding-1280.png) | [Telugu](fresh-ui/037/telugu-13.png) |
| Shifts | [360](fresh-ui/037/shifts-360.png) | [390](fresh-ui/037/shifts-390.png) | [768](fresh-ui/037/shifts-768.png) | [1280](fresh-ui/037/shifts-1280.png) | [Telugu](fresh-ui/037/telugu-14.png) |
| Shift Editor | [360](fresh-ui/037/shift-editor-360.png) | [390](fresh-ui/037/shift-editor-390.png) | [768](fresh-ui/037/shift-editor-768.png) | [1280](fresh-ui/037/shift-editor-1280.png) | [Telugu](fresh-ui/037/telugu-15.png) |
| Attendance Policies | [360](fresh-ui/037/policies-360.png) | [390](fresh-ui/037/policies-390.png) | [768](fresh-ui/037/policies-768.png) | [1280](fresh-ui/037/policies-1280.png) | [Telugu](fresh-ui/037/telugu-16.png) |
| Policy Rules Editor | [360](fresh-ui/037/policy-editor-360.png) | [390](fresh-ui/037/policy-editor-390.png) | [768](fresh-ui/037/policy-editor-768.png) | [1280](fresh-ui/037/policy-editor-1280.png) | [Telugu](fresh-ui/037/telugu-17.png) |
| Policy Assignment | [360](fresh-ui/037/assignment-360.png) | [390](fresh-ui/037/assignment-390.png) | [768](fresh-ui/037/assignment-768.png) | [1280](fresh-ui/037/assignment-1280.png) | [Telugu](fresh-ui/037/telugu-18.png) |

Visual approval: approved by the owner
