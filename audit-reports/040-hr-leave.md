# 040 · Staff and HR · Leave, pages 31–36

## Database and API

| Object | Change |
|---|---|
| `migrations/20261219210000_hr_leave.up.sql` | Adds three project-scoped tables and indexes. |
| `migrations/20261219210000_hr_leave.down.sql` | Removes these three tables on rollback. Export them first. Existing requests and workflow history survive. |
| `hr_leave_rules` | Holds versioned leave types by effective year, entitlement and carry cap in integer thousandths of a day. |
| `hr_leave_closures` | Identifies each year-end submission by company, project, year and retry key. |
| `hr_leave_carry` | Freezes opening, used and eligible carry days for each person and rule at submission. |
| `GET /api/v1/hr/leave/my` | Returns applications for the signed-in employee linked to each accessible project. |
| `GET /api/v1/hr/leave/approvals` | Reads submitted applications and their review history identifiers, including older HR work. |
| `GET /api/v1/hr/leave/calendar` | Returns approved and submitted leave overlapping a month, omitting reasons. |
| `GET /api/v1/hr/leave/balances` | Computes balances for each employee and effective type, using approved leave and prior approved carry. |
| `GET /api/v1/hr/leave/types` | Returns policy versions, stages, dates, allowances and editable projects. |
| `POST /api/v1/hr/leave/types` | Creates a validated draft with retry protection. |
| `PUT /api/v1/hr/leave/types/:id` | Updates a draft after checking its version and affected years. |
| `POST /api/v1/hr/leave/types/:id/submit` | Starts the shared manager and HR review for a rule. |
| `GET /api/v1/hr/leave/year-end` | Shows project totals, unresolved requests, missing matches, review state and close eligibility. |
| `POST /api/v1/hr/leave/year-end` | Records the audited snapshot and starts review atomically. Only approved snapshots feed the following year. |
| `GET /api/v1/hr/leave/:id` | Existing page 30 opens the draft selected from My Leave. |
| `POST /api/v1/hr/leave` | Checks all affected leave years before creating an application. |
| `PUT /api/v1/hr/leave/:id` | Checks the freeze before saving dates. |
| `POST /api/v1/hr/leave/:id/submit` | Checks the freeze before review. Final approval also checks the dates. |
| `GET /api/v1/workflow/protocol` | Reads the stages and action history for the selected document. |
| `POST /api/v1/workflow/tasks/:id/act` | Allows eligible reviewers to approve, return or reject. |
| `POST /api/v1/workflow/instances/:id/resubmit` | Allows the maker to resubmit a returned document. |
| `POST /api/v1/workflow/instances/:id/withdraw` | Allows withdrawal when the protocol permits it. |

All six paths already use `hr.employee.view` and `ff.hr.p0701` in the navigation registry. The flag is enabled for development, test and the CLS Infra demo. Rule and close writes also require `hr.attendance.manage`. The services check company and project access, validate input, audit changes and use the existing protocol and idempotency keys. No new permissions or flags were needed.

## Server tests

All 27 targeted tests passed. The HR route tests check successful reads and writes against real data and require HTTP 403 for the denied user on every registered HR staff route. They cover personal scope, calendar privacy, invalid periods, approved usage, replay protection, draft edits, independent decisions, frozen years and one-time carry into the next year.

## Phone review and pattern

The initial signed-in 360 px review found no horizontal overflow or undersized controls. The common problem was fixed content. The redesign uses the compact workdesk list as the primary pattern, with records and settings where a decision or edit is needed.

| Page | Initial finding | Updated layout |
|---|---|---|
| 31 · /leave/my | Example applications were unrelated to the employee. | Personal rows open details, workflow or the existing draft editor. One Apply Leave button starts a request. |
| 32 · /leave/approvals | Local review state could diverge from the protocol. | Select a row for dates, reason, status and permitted actions. |
| 33 · /leave/calendar | Four columns crowded names and dates. | A month picker filters an agenda in date order. |
| 34 · /leave/balances | Example figures concealed the source of days left. | Paginated cards show opening, entitlement, usage, remainder and carry. |
| 35 · /leave/types | A policy summary had no editor. | Settings open a draft form and independent review. |
| 36 · /leave/year-end | The static close summary offered no action. | Review project totals and blockers, open balances and confirm a freeze before submission. |

## Files changed

| File | Change |
|---|---|
| `src/server/modules/hr/leave.js` | Implements the ten leave endpoints, balance calculations and close transaction. |
| `src/server/modules/hr/routes.js` | Matches named leave paths before the existing record parameter. |
| `src/server/modules/hr/index.js` | Registers the two workflow document types and protects rules affecting frozen years. |
| `src/server/modules/hr/periods.js` | Checks leave freezes across calendar years. |
| `src/server/modules/hr/requests.js` | Shares the request query and enforces freezes throughout the application lifecycle. |
| `src/server/modules/hr/punches.js` | Exposes employee identity and latest work date for reuse. |
| `src/server/modules/hr/home.js` | Resolves numbered leave links and keeps older work links working. |
| `seeds/demo/two-projects.js` | Adds approved rules, personal drafts and approved leave through services for LVR-A and NH44-B. |
| `src/client/modules/hr/HrPage.jsx` | Directs pages through 36 to live data. |
| `src/client/modules/hr/StaffPages.jsx` | Connects the six reads, loading, retry, filters and saves. |
| `src/client/modules/hr/LeavePages.jsx` | Renders the six pages, empty states, review controls and forms. |
| `src/client/modules/hr/catalog.js` | Removes the redundant Apply Leave shortcut. |
| `src/client/modules/hr/home/labels.js` | Adds Telugu interface text. |
| `src/client/modules/hr/hr.css` | Sizes the responsive fact grids and period controls with shared tokens. |
| `tests/hr-routes.test.js` | Exercises the new routes, denials and approval effects. |
| `tests/demo-two-projects.test.js` | Verifies fixture totals and repeatability. |
| `tests/foundation-start.test.js` | Checks schema and audit totals. |
| `tests/hr-home.test.js` | Checks dashboard counts and linked leave records. |
| `e2e/hr-home.spec.js` | Updates the two-project dashboard expectations. |
| `e2e/hr-pages.spec.js` | Adds everySize and interactive leave, rule and year-end checks. |
| `docs/erp/DB_CHANGES.md` | Documents the migration and rollback. |
| `docs/erp/CLS_FULLSTACK_STATUS.md` | Updates the page and server inventory. |

## Checks

- `npm run migrate` succeeded. The two fresh `npm run seed:demo` passes wrote 5,634 and 0 rows including audit.
- `npm run erp:migration-check` passed 59 tests. `npm run erp:db-check` verified integrity, foreign keys, schema, 37 migration checksums and the company audit chain. `npm run erp:db-lint` checked 85 tables.
- `npm run erp:permission-audit` passed with 30 roles and 65 permissions. `npm run lint`, `npm run typecheck`, `npm run build`, `npm run erp:bundle-budget` and `node scripts/fullstack_smoke.mjs` passed. The build warned about dependency module directives.
- `npm test` passed 119 unit tests and 192 browser tests, including compact layout and shell visuals. `npm run erp:route-check` passed 96 tests. `npx playwright test e2e/hr-pages.spec.js` passed 48 tests with screenshot capture enabled.
- All six pages passed normal and XL checks at 360, 390, 768 and 1280 px. The checks detected no horizontal overflow, clipped controls, targets under 44 px or console errors. Status includes text and quantities use Indian grouping. Telugu passed the 360 px review. All 30 image links and dimensions were verified. `git diff --check` passed.

## Assumptions and limits

- The design ZIP was unavailable. Review used the written requirements and existing compact layout. Shared breadcrumbs and stored data retain their existing language.
- The demo uses calendar years, inclusive dates, 12 casual days with zero carry and 18 annual days with a six-day carry cap. The cap is a demo assumption. HR can submit new effective-year policies for approval.
- A pending application blocks closure. An approved entry without a matching rule also blocks closure to prevent lost days. Legacy HR-2 has no separate type field and uses the original title for matching.
- The maker cannot approve their own submission. In the demo, payroll can submit for the project manager and HR to review. A submission by the sole HR reviewer requires another eligible HR reviewer.

## Screenshots

| Page | 360 × 740 | 390 × 844 | 768 × 1024 | 1280 × 800 | Telugu 360 |
|---|---|---|---|---|---|
| My Leave | [360](fresh-ui/040/my-360.png) | [390](fresh-ui/040/my-390.png) | [768](fresh-ui/040/my-768.png) | [1280](fresh-ui/040/my-1280.png) | [Telugu](fresh-ui/040/telugu-31.png) |
| Leave Approvals | [360](fresh-ui/040/approvals-360.png) | [390](fresh-ui/040/approvals-390.png) | [768](fresh-ui/040/approvals-768.png) | [1280](fresh-ui/040/approvals-1280.png) | [Telugu](fresh-ui/040/telugu-32.png) |
| Team Leave Calendar | [360](fresh-ui/040/calendar-360.png) | [390](fresh-ui/040/calendar-390.png) | [768](fresh-ui/040/calendar-768.png) | [1280](fresh-ui/040/calendar-1280.png) | [Telugu](fresh-ui/040/telugu-33.png) |
| Leave Balance Report | [360](fresh-ui/040/balances-360.png) | [390](fresh-ui/040/balances-390.png) | [768](fresh-ui/040/balances-768.png) | [1280](fresh-ui/040/balances-1280.png) | [Telugu](fresh-ui/040/telugu-34.png) |
| Leave Types & Rules | [360](fresh-ui/040/types-360.png) | [390](fresh-ui/040/types-390.png) | [768](fresh-ui/040/types-768.png) | [1280](fresh-ui/040/types-1280.png) | [Telugu](fresh-ui/040/telugu-35.png) |
| Year-End Processing | [360](fresh-ui/040/year-end-360.png) | [390](fresh-ui/040/year-end-390.png) | [768](fresh-ui/040/year-end-768.png) | [1280](fresh-ui/040/year-end-1280.png) | [Telugu](fresh-ui/040/telugu-36.png) |

Visual approval: approved by the owner
