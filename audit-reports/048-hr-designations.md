# CLS Infra ERP · 048 · Designations and staff details

## Database and services

- `20261220020000_hr_designations.up.sql` adds the profile reference, assignment table and indexes. The migration ledger applies the column change once.
- `iam_profiles.designation_id` supplies a sign-off title for a user without a linked employee. Generated and approved report signatures retain the role fallback.
- `hr_designation_history` stores employee, designation, grade, level, effective dates, reason and approving user. A new assignment closes the previous interval on the effective date. The assigning manager is recorded as approver.
- `hr_people` keeps the current designation. The demo seed fills the one Lakeview gap and two NH-44 gaps using existing roster roles. All 52 demo employees have assignments.
- `core_feature_flags` stores the CLS company setting `hr.designation.required`. The demo seed respects a later opt-out.
- `20261220020000_hr_designations.down.sql` removes history and the profile reference. Export those records before rollback.

## Routes

- `GET /api/v1/hr/employees?designationId=none` filters missing assignments across permitted projects.
- `GET /api/v1/hr/employees/counts?by=designation` includes each active designation and the unassigned total.
- `GET /api/v1/hr/employees/options` provides the active list and required setting.
- `POST /api/v1/hr/employees` returns 422 with “Pick a designation” when required. Successful creation opens history.
- `PUT /api/v1/hr/employees/:id` records changes and retains access to legacy staff.
- `GET /api/v1/hr/employees/:id` includes grade, level and history.
- `GET /api/v1/hr/employees/:id/designation-history` returns dated assignments for the selected employee.
- `GET /api/v1/iam/organisation` includes staff counts by designation for accessible projects.

The existing HR feature flag and employee read and create permissions protect the HR routes. Organisation keeps its own project scope and org.view permission.

Writes use the existing audit chain and the HR module flag ff.hr.p0701.

## Verification

The designation tests cover required and optional creation, legacy filtering, project totals, a promotion, history and sign-off fallback. Route tests check denied access with HTTP 403. Browser tests filter and group the directory, create a staff member and check the saved record.

A clean migration applied 43 migrations. Database lint checked 94 tables. Integrity, foreign keys and audit chains passed. The seed wrote 7,664 rows including audit on its first run and zero on replay. The permission audit checked 30 roles and 75 permissions. All 59 foundation checks passed.

Lint, typecheck, production build, bundle limits and the full-stack smoke walk passed. npm test passed 132 unit and integration tests and 228 browser tests. Separate reruns passed 120 route tests and 87 HR tests on mobile, tablet and desktop. The layout checks include enlarged text and 44 px touch targets.

## Screens

- Employee Directory shows names, job and grade with filtering and grouping.
- New Employee places the searchable designation picker immediately after the name and fills the grade.
- Employee 360 shows two facts per phone row and expandable assignment history.
- Staff and HR opens the filtered directory from the Without designation tile. The demo total is zero.
- Organisation shows server counts on the Designations tab. Sign-off uses the existing staff account link. A missing profile title falls back to the role.

### Client files

- `Employees.jsx` places the picker and reason field, renders grade, level and history.
- `StaffPages.jsx` applies the missing designation filter from the tile.
- `AccountPage.jsx` shows staff totals by designation.
- `hr.css` keeps employee facts in two phone columns.
- `home/labels.js` supplies Telugu strings.

## Screenshots

- Directory · [360 px](fresh-ui/21-hr/048-directory-360.png) · [390 px](fresh-ui/21-hr/048-directory-390.png) · [768 px](fresh-ui/21-hr/048-directory-768.png) · [1280 px](fresh-ui/21-hr/048-directory-1280.png)
- Employee · [360 px](fresh-ui/21-hr/048-employee-360.png) · [390 px](fresh-ui/21-hr/048-employee-390.png) · [768 px](fresh-ui/21-hr/048-employee-768.png) · [1280 px](fresh-ui/21-hr/048-employee-1280.png)
- New · [360 px](fresh-ui/21-hr/048-new-360.png) · [390 px](fresh-ui/21-hr/048-new-390.png) · [768 px](fresh-ui/21-hr/048-new-768.png) · [1280 px](fresh-ui/21-hr/048-new-1280.png)
- Organisation · [360 px](fresh-ui/21-hr/048-organisation-360.png) · [390 px](fresh-ui/21-hr/048-organisation-390.png) · [768 px](fresh-ui/21-hr/048-organisation-768.png) · [1280 px](fresh-ui/21-hr/048-organisation-1280.png)

Visual approval: pending with the owner
