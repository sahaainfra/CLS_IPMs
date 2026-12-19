# 034 · Staff and HR dashboard

## Back end

| Object | Change |
|---|---|
| `20261219150000_hr_expiries.up.sql` | Adds project and person foreign keys, expiry indexes and a check distinguishing contractor documents from personal records. |
| `20261219150000_hr_expiries.down.sql` | Removes the expiry table. Export it before rollback. |
| `hr_expiries` | Adds company, project, category, person or contractor, document, expiry date and standard audit/version fields. Four demo records are inserted once through the HR service. |
| `hr_people`, `hr_attendance`, `hr_work` | Read the existing roster, attendance dates, proof status, designation, work owner, reference, due date and document number. |
| `wf_instances`, `wf_tasks` | Read current approval states and active steps. |
| `GET /api/v1/hr/home?projectId=all` | Returns server time, permitted project choices, attendance dates, tiles, chart, chip totals, grouped counts, work links, step bars and expiry alerts inside data. Empty projectId also means all assigned projects. |
| `GET /api/v1/hr/register` | Shares the register query with the dashboard and retains its stricter combined permission check. |
| `GET /api/v1/ui/launchpad` | Uses the scoped HR counts for open and late work. |
| `GET /api/v1/ui/home/needs-you` | Existing workflow integration supplies the assigned Manager and HR reviews. No duplicate queue entries. |

The dashboard uses ff.hr.p0701 and hr.employee.view. The service excludes worker counts and records for people without hr.worker.view, checks att.register.view for attendance and checks hr.employee.create for Add staff. The API rejects signed-out access, unpermitted users, malformed filters and inaccessible projects. No new flags or permissions.

## Verification

Both HR server tests passed, including changes to stored attendance and work, all project scopes, flag and permission checks, record links, approval steps, chart and launchpad values, and Indian number grouping.

| Scope | People | Present | Missing ID | Missing designation | All / Late / Waiting / Done | Open |
|---|---:|---:|---:|---:|---|---:|
| Both | 498 | 474 | 6 | 3 | 6 / 3 / 1 / 1 | 5 |
| Lakeview Residency | 322 | 305 | 2 | 1 | 3 / 0 / 1 / 1 | 2 |
| NH-44 Bridge Package | 176 | 169 | 4 | 2 | 3 / 3 / 0 / 0 | 3 |

The attendance snapshot and expiry window use the latest recorded attendance day, 18 December 2026 for both projects. The as-of timestamp shows the response time in IST. The requested Fix needed row counts as Late while blocked at Manager even though its correction date is 20 December.

## Files

| File | Change |
|---|---|
| `src/server/modules/hr/home.js` | Builds the scoped HR response with buildHome. |
| `src/server/modules/hr/register.js` | Shares roster and approval queries. |
| `src/server/modules/hr/index.js` | Mounts the dashboard and provisions audited expiries. |
| `src/server/modules/ui/routes.js` | Registers HR launchpad counts. |
| `seeds/demo/hr.js` | Holds the expiry demo data and project seed inputs. |
| `scripts/permission-audit.mjs` | Checks dashboard registration. |
| `src/client/modules/hr/index.js` | Lazy-loads the first HR page using the existing flag and permission. |
| `src/client/modules/hr/HrPage.jsx` | Restricts page choices, links Workforce Dashboard and resolves linked leave, training and requisition records by their server identifiers. |
| `src/client/modules/hr/home/homeConfig.js` | Maps tile order, actions, routes, Indian formatting and API work items. |
| `src/client/modules/hr/home/HrHomePage.jsx` | Uses ScopedHome and renders the server expiry records. |
| `src/client/modules/hr/home/labels.js` | Supplies Telugu labels and shares common dashboard translations. |
| `src/client/modules/hr/people.js` | Removes client dashboard counts and shares expiry inputs with the existing person page. |
| `src/client/platform/shell/AppShell.jsx` | Passes session, language, scoped navigation and project switching to HR. |
| `src/client/platform/workdesk/ScopedHome.jsx` | Supports record links, server action availability and the expiry panel. |
| `src/client/platform/workdesk/WorkList.jsx` | Includes the translated work-list heading for HR. |
| `tests/hr-home.test.js` | Verifies real HTTP requests, service scope and config mapping. |
| `tests/foundation-start.test.js` | Updates migration and audit expectations. |
| `e2e/hr-home.spec.js` | Exercises real sessions, project switching, filters, record links, layout and denied access. |
| `docs/erp/DB_CHANGES.md` | Records the migration and rollback. |
| `docs/erp/CLS_FULLSTACK_STATUS.md` | Updates the route, table and migration inventory. |

## Checks and previews

- Migration and all 59 foundation checks passed. Database lint covered 72 tables. Permission audit, lint, typecheck, production build and bundle budget passed.
- A fresh demo seed wrote 4,925 rows including audit. The second wrote zero. Integrity, foreign keys, schema, 30 migration checksums and the audit chain verified.
- The final npm test run passed all 106 unit and integration tests and all 156 browser tests. The separate route check passed all 78 cases. Two initial mobile timeouts in app-frame and colour passed on the clean full rerun.
- The dedicated HR browser spec passed all three projects. Normal and XL checks covered 360, 390, 768 and 1280 pixels, 44-pixel targets and horizontal overflow. A separate Telugu run passed all four widths. The payroll session hid Add staff and opened the numbered leave record.

[360 px](fresh-ui/034/hr-360.png) · [390 px](fresh-ui/034/hr-390.png) · [768 px](fresh-ui/034/hr-768.png) · [1280 px](fresh-ui/034/hr-1280.png) · [Full mobile](fresh-ui/034/hr-360-full.png) · [Full desktop](fresh-ui/034/hr-1280-full.png) · [Telugu mobile](fresh-ui/034/telugu-360.png) · [Telugu desktop](fresh-ui/034/telugu-1280.png)

## Scope and limitations

The two reference PNGs were unavailable. The layout follows the written brief, existing compact shell and shared work-desk kit. No exact image comparison was possible. The existing employee, worker and attendance destinations still use their prior demo lists. This prompt connects the home dashboard. Open routes to the selected person, filtered register or named work item. No linked record offers a direct next-step or reminder action. The missing-proof item covers four workers, so there is no single photo target. The existing document picker is available after choosing an individual missing document. The seeded new hire has no missing photo.

Visual approval: pending with the owner
