# 043 · Training and certifications · Pages 49–54

## Database and API

These three consecutive prompts share one migration and one set of checks. The migration is applied once.

| Object | Change |
|---|---|
| `migrations/20261219230000_hr_development.up.sql` | Adds document and attendance storage with project and person keys, checks, indexes and versions. |
| `migrations/20261219230000_hr_development.down.sql` | Drops attendance first and then documents. Export both before rollback. Existing personnel, licence and workflow history survive. |
| `hr_staff_documents` | Stores employee requests, course definitions, session dates and venues, goals and appraisals. Creation keys are unique per company and actor. |
| `hr_training_attendance` | Records a single booking or attendance outcome and skill level per session and staff member. |
| `hr_expiries` | Reuses certificate records for creation and renewal. |
| `hr_work` | Keeps existing induction records visible. |
| `hr_people` | Supplies project staff counts and participant names. |
| `GET /api/v1/hr/training` | Combines scheduled classes with historical inductions ordered by date. |
| `GET /api/v1/hr/training/session` | Reads sessions, approved course options, staff choices and participation outcomes. |
| `POST /api/v1/hr/training/session` | Creates a training session with a retry key. |
| `PUT /api/v1/hr/training/session/:id` | Updates the training session after a version and project check. |
| `PUT /api/v1/hr/training/session/:id/attendance` | Books a participant or records absence or completion with proficiency. |
| `GET /api/v1/hr/training/certifications` | Returns scoped certificates, employee names, expiry dates and status. |
| `POST /api/v1/hr/training/certifications` | Creates a certificate with a retry key. |
| `PUT /api/v1/hr/training/certifications/:id` | Updates the certificate after a version and project check. |
| `GET /api/v1/hr/training/skills` | Returns completed training and recorded proficiency per participant. |
| `GET /api/v1/hr/training/compliance` | Counts distinct completions, required staff and remaining staff per approved mandatory course. |
| `GET /api/v1/hr/training/mine` | Uses the signed-in person’s project link for bookings, attendance and skills. |
| `GET /api/v1/hr/home` | The existing expiry alert now opens the selected certificate. |

All paths retain their navigation entries and the existing ff.hr.p0701 flag, enabled in development, test and the demo company. Reads use hr.employee.view except cards (hr.worker.view) and My Team (hr.employee.team.view). The new hr.self.request, hr.training.manage and hr.performance.manage grants are assigned to HRMGR and PAY. The service checks actor, company, project and permission, audits writes and reuses the shared workflow history and events. The maker cannot approve their own submission. The demo uses payroll as maker for records that need both reviewers.

## Server tests

All 20 HR route tests passed. The 39 endpoints across prompts 042–044 were checked for permitted requests, denied users, invalid inputs and out-of-scope projects. Tests also cover both projects, personal isolation, stale versions, retries, reviewer assignment, return with a remark, a corrected resubmission, approvals, attendance, compliance and goal progress.

## Initial 360 px review and patterns

No initial page-level overflow or undersized controls were detected. The compact workdesk list is the common pattern, with record, form and settings views for individual actions.

| Page | Initial finding | Change |
|---|---|
| 49 · /training | Two fixed examples and repeated detail. | Date-ordered agenda with session links. |
| 50 · /training/session | Static participant totals. | Record with scheduling, attendance and skill controls. |
| 51 · /training/certifications | Sample expiry dates. | Certificate register with creation and renewal. |
| 52 · /training/skills | Four columns crowded names and skill levels. | Stacked employee and skill records. |
| 53 · /training/compliance | Fixed completion totals. | Fact cards with required, completed and pending figures. |
| 54 · /training/mine | Sample bookings with no employee link. | Personal training list with dates and outcomes. |

## Shared files changed

| File | Change |
|---|---|
| `src/shared/hrDevelopment.js` | Maps the 18 existing pages to their HR resources and document types. |
| `src/server/modules/hr/routes.js` | Dispatches all 39 new method and path pairs through the existing HR router. |
| `src/server/modules/hr/development.js` | Scopes reads, validates changes, writes audit records and projects page data. |
| `src/server/modules/hr/index.js` | Registers both tables and the HR_STAFF_DOC workflow resolver. |
| `seeds/demo/hr-development.js` | Builds project-specific fixtures through services with stable retry keys. |
| `seeds/demo/two-projects.js` | Runs the guarded fixture inside the existing demo transaction. |
| `src/client/modules/hr/HrPage.jsx` | Enables live pages through 60 and removes the obsolete matrix renderer. |
| `src/client/modules/hr/StaffPages.jsx` | Uses shared loading skeletons, retry, query, pagination and save handling. |
| `src/client/modules/hr/Development.jsx` | Renders live records, forms, approval controls and print output. |
| `src/client/modules/hr/catalog.js` | Removes the old sample rows and local forms and connects related pages. |
| `src/client/modules/hr/Directory.jsx` | Retains the shared checklist and designation view and removes the local card register. |
| `src/client/modules/hr/home/HrHomePage.jsx` | Links certificate expiry alerts to the matching record. |
| `src/client/modules/hr/home/labels.js` | Adds Telugu interface labels and validation messages. |
| `src/client/modules/hr/hr.css` | Uses shared spacing and responsive facts, wraps long values and isolates printed cards. |
| `tests/hr-routes.test.js` | Checks the service contract, denials, privacy, calculations and review cycles. |
| `tests/demo-two-projects.test.js` | Checks training attendance and certificate row counts. |
| `tests/foundation-start.test.js` | Updates the migration and audit totals. |
| `e2e/two-projects.spec.js` | Checks that signed-out users see the login link and no team records. The isolated HR test checks the signed-in roster. |
| `e2e/hr-pages.spec.js` | Exercises each group with everySize and tests printing, forms and workflow persistence. |
| `docs/erp/PERMISSION_BASELINE.json` | Registers the three write grants in the shared authorisation baseline. |
| `docs/erp/DB_CHANGES.md` | Documents the migration and rollback. |
| `docs/erp/CLS_FULLSTACK_STATUS.md` | Updates the inventory and links all three reports. |

## Verification

- The workspace migration applied. On an isolated database, two guarded demo seed passes wrote 7,218 and 0 rows including audit.
- npm run erp:migration-check passed 59 tests. Database lint checked 88 tables. The database check verified integrity, foreign keys, 39 checksums and the audit chain. The permission audit passed with 30 roles and 69 permissions.
- Lint, typecheck, production build, bundle budget and the full-stack smoke and audit walk passed. The bundler warned about dependency module directives.
- The clean `npm test` rerun passed 126 unit tests and 210 browser tests, including compact layout and shell visuals. The initial run exposed an outdated signed-out roster assertion and a login limit after extra shared-server checks. The corrected tests isolate signed-in roster checks without changing login limits.
- `npm run erp:route-check` passed 108 tests. `npx playwright test e2e/hr-pages.spec.js` passed 66 tests with screenshot capture enabled.
- The 18 screens passed normal and XL layout checks at 360, 390, 768 and 1280 px. The checks detected no horizontal overflow, clipped controls, targets under 44 px or console errors. The Telugu layouts passed at 360 px. All 90 screenshot links and dimensions were verified. `git diff --check` passed.

## Assumptions and limits

The compliance denominator is all staff in the project. Each person counts once per approved mandatory course. No renewal interval or trade-specific requirement was supplied. The demo has two completed staff per project, leaving 32 of 34 at Lakeview and 16 of 18 at NH44-B. Historical inductions keep their original aggregate headcounts and do not grant individual skills. Certificate warnings use the dashboard’s 30-day window from the latest attendance date.

The design ZIP was unavailable. Review followed the written requirements and compact workdesk kit. Stored names, entered data and shared shell breadcrumbs retain their existing language. Demo writes and browser tests ran on isolated databases.

## Screenshots

| Page | 360 × 740 | 390 × 844 | 768 × 1024 | 1280 × 800 | Telugu 360 |
|---|---|---|---|---|---|
| Training Calendar | [360](fresh-ui/043/49-360.png) | [390](fresh-ui/043/49-390.png) | [768](fresh-ui/043/49-768.png) | [1280](fresh-ui/043/49-1280.png) | [Telugu](fresh-ui/043/49-te.png) |
| Training Session | [360](fresh-ui/043/50-360.png) | [390](fresh-ui/043/50-390.png) | [768](fresh-ui/043/50-768.png) | [1280](fresh-ui/043/50-1280.png) | [Telugu](fresh-ui/043/50-te.png) |
| Certifications & Licences | [360](fresh-ui/043/51-360.png) | [390](fresh-ui/043/51-390.png) | [768](fresh-ui/043/51-768.png) | [1280](fresh-ui/043/51-1280.png) | [Telugu](fresh-ui/043/51-te.png) |
| Skill Matrix | [360](fresh-ui/043/52-360.png) | [390](fresh-ui/043/52-390.png) | [768](fresh-ui/043/52-768.png) | [1280](fresh-ui/043/52-1280.png) | [Telugu](fresh-ui/043/52-te.png) |
| Mandatory Training Compliance | [360](fresh-ui/043/53-360.png) | [390](fresh-ui/043/53-390.png) | [768](fresh-ui/043/53-768.png) | [1280](fresh-ui/043/53-1280.png) | [Telugu](fresh-ui/043/53-te.png) |
| My Training | [360](fresh-ui/043/54-360.png) | [390](fresh-ui/043/54-390.png) | [768](fresh-ui/043/54-768.png) | [1280](fresh-ui/043/54-1280.png) | [Telugu](fresh-ui/043/54-te.png) |

Visual approval: approved by the owner
