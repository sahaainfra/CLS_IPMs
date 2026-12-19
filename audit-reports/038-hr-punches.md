# 038 · Staff and HR · Attendance pages 19–24

## Database and API

| Object | What changed |
|---|---|
| `migrations/20261219190000_hr_punches.up.sql` | Adds both tables, scoped references, constraints and indexes. |
| `migrations/20261219190000_hr_punches.down.sql` | Removes the two new tables on rollback. Export them first. Daily marks remain in the existing register. |
| `hr_punch_profiles` | Links each user to a staff code and selfie requirement within a project. |
| `hr_punches` | Stores individual and aggregate events, the local timestamp, work day, direction, lateness, author and retry data. Crew quantities use integer thousandths. |
| `hr_attendance` | Individual arrivals set the existing daily mark to present. Aggregate crew entries cannot identify individuals and do not change their marks. |
| `GET /api/v1/hr/punch` | Returns permitted sites, linked staff, current punch state and history. |
| `POST /api/v1/hr/punch` | Records an arrival or departure with server time and validates the simulated boundary and required preview consent. |
| `GET /api/v1/hr/crew-punch` | Returns roster groups, capacity and recent crew events. |
| `POST /api/v1/hr/crew-punch` | Checks crew membership, capacity, order and matching departure headcount. |
| `GET /api/v1/hr/kiosk` | Returns permitted projects and recent kiosk punches. |
| `POST /api/v1/hr/kiosk` | Records a dated event for an existing project staff code. |
| `GET /api/v1/hr/anomalies` | Finds unclosed prior work days and late arrivals. |
| `GET /api/v1/hr/today` | Reads each project's latest recorded day, with present, absent and unmarked states. |
| `GET /api/v1/hr/monthly` | Counts present and recorded days per person for the selected month. Defaults to the latest month in scope. |

All six navigation entries already use `ff.hr.p0701` and `att.register.view`. The services check the gate, permission, company and project. Writes additionally require `hr.attendance.manage`, a valid idempotency key and a transaction. Repeating a request returns the original event. Conflicting reuse returns 409. Each changed row has an audit entry.

## Server verification

All eight tests in `tests/hr-routes.test.js` passed, including 200 field checks and denied 403 calls for the nine endpoints. The tests cover malformed dates, missing keys, an out-of-project employee, invalid crew counts, consent, boundary checks, retries, order conflicts, attendance totals and the audit chain. A 20:10 arrival and 05:00 exit at NH-44 count as one work day.

The isolated CLS Infra demo links two users to each project, seeds six events and adds one earlier attendance mark. The 18 December snapshot still has 305 present at Lakeview and 169 at NH-44. The 498-person register distinguishes unmarked days from absences. The seed produced 5,320 changes including audits on a fresh database and zero on replay.

## Review at 360 px

The baseline passed the width and control-size checks. The review found these additional issues.

| Page | Finding | Shared workdesk pattern |
|---|---|---|
| 19 | The signed-in site selector displayed only a separator and missed the selfie requirement. | Form with site, employee, boundary, consent, phone action bar and recent events. |
| 20 | The free-text crew field offered no capacity check. The draft action fell below the first viewport. | Form with project roster, maximum count and paired action controls. |
| 21 | The local draft could not confirm a staff code or show recent saves. | Form with staff code, date, time, direction and saved history. |
| 22 | A sample list and expanded detail repeated the first issue and crowded the screen. | List with one card per issue and a worded status. |
| 23 | The directory showed static presence without the date of the mark. | Searchable list with work date, grouping and paging. |
| 24 | The page picker shortened its title and each row repeated assumed monthly figures. | List with a month selector, recorded totals and a full heading. |

## Files

| File | Change |
|---|---|
| `src/server/modules/hr/punches.js` | Implements scoped attendance reads and audited punch writes. |
| `src/server/modules/hr/attendance.js` | Shares the existing time validator. |
| `src/server/modules/hr/routes.js` | Registers and dispatches the nine routes. |
| `src/server/modules/hr/index.js` | Declares the two new tables. |
| `seeds/demo/two-projects.js` | Provisions staff links and punches through guarded services. |
| `src/client/modules/hr/HrPage.jsx` | Directs all six pages to authenticated data. |
| `src/client/modules/hr/StaffPages.jsx` | Connects queries, paging, loading skeletons, save errors and retries. |
| `src/client/modules/hr/PunchPage.jsx` | Uses server state for page 19 and preserves the separate My Day demo. |
| `src/client/modules/hr/PunchPages.jsx` | Renders crew and kiosk entry, event history, anomalies and registers. |
| `src/client/modules/hr/Directory.jsx` | Removes the superseded attendance pages and fixed monthly counts. |
| `src/client/modules/hr/catalog.js` | Removes local forms and sample anomalies. |
| `src/client/modules/hr/home/labels.js` | Adds Telugu labels and validation messages. |
| `src/client/modules/hr/hr.css` | Uses compact responsive forms and wrapping status cards. |
| `tests/hr-routes.test.js` | Exercises allowed and denied requests and event persistence. |
| `tests/demo-two-projects.test.js` | Checks seed counts, replay and audits. |
| `tests/foundation-start.test.js` | Updates migration, health and audit expectations. |
| `e2e/hr-pages.spec.js` | Checks every size, consent, project switching and persistence after reload. |
| `docs/erp/DB_CHANGES.md` | Records migration and rollback scope. |
| `docs/erp/CLS_FULLSTACK_STATUS.md` | Updates module and registry totals. |

## Checks

- `npm run migrate` applied the migration. `erp:migration-check` passed 59 tests. `erp:db-lint` checked 80 tables. `erp:db-check` verified integrity, foreign keys, 35 checksums and the company audit chain.
- `erp:permission-audit` passed with 30 roles and 65 permissions. Lint, typecheck, production build, bundle budget and the full-stack smoke and audit walk passed.
- `npm test` passed 114 unit and 177 browser tests including compact layout and shell visuals. `npm run erp:route-check` passed 90 tests. `npx playwright test e2e/hr-pages.spec.js` passed 33 tests.
- All six pages passed checks at 360, 390, 768 and 1280 px in normal and XL text. The tests found no horizontal scroll, clipped controls, touch targets under 44 px or console errors. Telugu layouts also passed at 360 px. Verified 30 screenshot paths and dimensions and ran `git diff --check`.

## Scope and limits

The design ZIP was unavailable. The review used the written brief and compact workdesk. Shared breadcrumbs and stored names retain their existing language. The site boundary is simulated. The server receives confirmation flags only. No selfie or coordinates are uploaded. Separate My Day remains a device demo.

The seed uses dated snapshots. Attendance Today explicitly labels the latest recorded date for each project. Monthly totals include only recorded days. The service infers overnight work days through the scheduled finish when exactly one shift is approved. Late arrival detection also requires an effective approved policy assignment. Punch records are append-only. Regularisation and approval belong to later pages 26 and 28. These six screens do not change their workflows.


## Screenshots

| Page | 360 × 740 | 390 × 844 | 768 × 1024 | 1280 × 800 | Telugu 360 |
|---|---|---|---|---|---|
| Punch In/Out | [360](fresh-ui/038/punch-360.png) | [390](fresh-ui/038/punch-390.png) | [768](fresh-ui/038/punch-768.png) | [1280](fresh-ui/038/punch-1280.png) | [Telugu](fresh-ui/038/telugu-19.png) |
| Crew Punch | [360](fresh-ui/038/crew-360.png) | [390](fresh-ui/038/crew-390.png) | [768](fresh-ui/038/crew-768.png) | [1280](fresh-ui/038/crew-1280.png) | [Telugu](fresh-ui/038/telugu-20.png) |
| Kiosk Mode | [360](fresh-ui/038/kiosk-360.png) | [390](fresh-ui/038/kiosk-390.png) | [768](fresh-ui/038/kiosk-768.png) | [1280](fresh-ui/038/kiosk-1280.png) | [Telugu](fresh-ui/038/telugu-21.png) |
| Attendance Anomalies | [360](fresh-ui/038/anomalies-360.png) | [390](fresh-ui/038/anomalies-390.png) | [768](fresh-ui/038/anomalies-768.png) | [1280](fresh-ui/038/anomalies-1280.png) | [Telugu](fresh-ui/038/telugu-22.png) |
| Attendance Today | [360](fresh-ui/038/today-360.png) | [390](fresh-ui/038/today-390.png) | [768](fresh-ui/038/today-768.png) | [1280](fresh-ui/038/today-1280.png) | [Telugu](fresh-ui/038/telugu-23.png) |
| Monthly Attendance Register | [360](fresh-ui/038/monthly-360.png) | [390](fresh-ui/038/monthly-390.png) | [768](fresh-ui/038/monthly-768.png) | [1280](fresh-ui/038/monthly-1280.png) | [Telugu](fresh-ui/038/telugu-24.png) |

Visual approval: approved by the owner
