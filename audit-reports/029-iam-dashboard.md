# 029 · Users and access dashboard

## Back end

| Change | Behavior |
| --- | --- |
| `migrations/20261219110000_iam_account_roles.up.sql` | Adds `iam_account_roles` with a company index and a unique account reference. |
| `iam_account_roles` | Stores `id`, `company_id`, `account_id`, `role_group`, creation and update times and actors, `deleted_at` and `version`. Site, Office and Partners are reporting groups and grant no permissions. |
| `migrations/20261219110000_iam_account_roles.down.sql` | Removes only the new reporting table. Back up group data before rollback. |
| `GET /api/v1/iam/home?projectId=` | Returns scoped projects, four tiles, chips, workflow steps, record links, open and late totals, role bars and the calculation time. Empty or omitted scope and `all` select all permitted projects. |
| `GET /api/v1/iam/home?projectId=…&view=users` | Returns account observations for the authorized Users list. Accounts without a linked login use their project account code. |
| `GET /api/v1/iam/access?projectId=…` | Adds the protected account count and approval status to the existing project data and recognizes withdrawn requests. |
| `GET /api/v1/ui/launchpad` | Uses IAM work totals for the selected scope. Both projects have four open requests and one late item. |
| `GET /api/v1/ui/home/needs-you` | The existing workflow provider already returns the administrator’s two actionable IAM approvals. Tests match the instance IDs for each scope and check for duplicates. |

The home requires `iam.user.view` and the existing Users flag `ff.iam.p0203`, following the explicit flag instruction. The Access requests tile and record links require `iam.assignment.view`. No permissions or flags were added. The service checks sign-in, company, project, flag and view. It returns 403 for denied access, 404 for a disabled flag and 422 for invalid project syntax or view.

The account group seed uses the existing provisioning transaction and writes one audit entry per new group. A unique account key prevents duplicate writes. Company-only identities were grouped under Office. Remaining demo accounts were distributed to match the supplied totals. Existing sign-in roles and approval decisions are preserved.

| Scope | Users | Requests | Unused ≥ 60 days | Two-step | Site / Office / Partners | All / Late / Waiting / Done |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| Both | 86 | 5 | 7 | 92% | 51 / 24 / 11 | 6 / 1 / 1 / 2 |
| Lakeview Residency | 52 | 2 | 4 | 94% | 28 / 16 / 8 | 3 / 0 / 1 / 1 |
| NH-44 Bridge Package | 34 | 3 | 3 | 88% | 23 / 8 / 3 | 3 / 1 / 0 / 1 |

Two-step coverage uses 79 protected accounts out of 86. Inactivity and overdue labels use the account observation date. The displayed calculation time uses IST. The removal stays in the work list and is excluded from the five access requests.

### Server verification

- `tests/iam-home.test.js` passed both tests covering all three scopes, live changes, denied requests, validation, disabled flags, launchpad, approval IDs, list records, links, formatting and step mapping.
- `tests/demo-two-projects.test.js` passed five tests including audited role groups, approval decisions, manager scope and replay.
- `tests/foundation-auth.test.js` uses GET for the home route in the authentication checks.
- `tests/foundation-start.test.js` checks the new migration count and 86 additional audit events.

### Implementation files

| File | Change |
| --- | --- |
| `src/server/modules/iam/home.js` | Builds the scoped dashboard and Users view using the shared home helper. |
| `src/server/modules/iam/access.js` | Provisions and audits account groups and reads workflow and two-step state. |
| `src/server/modules/iam/routes.js` | Registers the IAM home read. |
| `src/server/modules/iam/service.js` | Dispatches the request with the authenticated actor and clock. |
| `src/server/modules/registry.js` | Registers the account group table. |
| `src/server/modules/ui/routes.js` | Shares launchpad aggregation between company setup and IAM. |
| `seeds/demo/iam.js` | Adds group assignments to the existing demo accounts. |
| `docs/erp/DB_CHANGES.md` | Records the migration and rollback scope. |
| `docs/erp/CLS_FULLSTACK_STATUS.md` | Updates table, migration and route counts. |

## Screens

| File under src/client | Change |
| --- | --- |
| `modules/iam/index.js` | Loads Users and access home lazily as the first entry. |
| `modules/iam/home/homeConfig.js` | Supplies tile order, destinations, permissions, filter terms and Indian number formatting. |
| `modules/iam/home/IamHomePage.jsx` | Binds IAM data and labels to the shared dashboard. |
| `modules/iam/strings.js` | Adds Telugu dashboard labels and reuses shared translations. |
| `platform/workdesk/ScopedHome.jsx` | Shares the existing company dashboard’s loading, retry, project labels, server values and IST timestamp. |
| `platform/workdesk/dashboard.css` | Moves the existing dashboard styles into the shared kit. |
| `modules/core/home/CoreHomePage.jsx` | Uses the shared dashboard wrapper. |
| `modules/core/home/homeConfig.js` | Identifies the tile controlling the existing number series action. |
| `platform/workdesk/AdminPage.jsx` | Opens scoped account and assignment registers with search and expanded record links. |
| `platform/workdesk/WorkList.jsx` | Shows the work list heading on IAM. |
| `platform/workdesk/useModuleHome.js` | Requests the Users view using the existing cancellable loader. |
| `platform/shell/AppShell.jsx` | Preserves explicit Both projects selection in IAM home URLs. |

## Checks

- `npm run migrate` applied migration 26. The next run found nothing to apply.
- `npm run erp:migration-check` passed 59 tests. `npm run erp:db-lint` checked 65 tables.
- `npm run erp:permission-audit` checked 15 IAM routes, 30 roles and 63 permissions.
- Two `npm run seed:demo` runs on an isolated test database with `ERP_DEMO_SEED=true` wrote 1,769 rows including audit entries, then zero. `npm run erp:db-check` verified integrity, foreign keys, schema, 26 checksums and the seeded audit chain.
- `npm run lint`, `npm run typecheck`, `npm run build`, `npm run erp:bundle-budget` and `git diff --check` passed.
- `npm test` passed 101 unit and integration tests and 159 browser tests, including compact layout and shell visual checks.
- `npx playwright test e2e/iam-home.spec.js` passed all three browser projects across four viewport sizes.
- Early runs exposed a standalone heading mismatch, a shared login limit and a Vite build that left subsequent React tests using incompatible development and production builds. The heading now matches the brief. `e2e/two-projects-fixture.js` provides isolated seeded servers and restores the worker environment after building. `e2e/core-pages.spec.js` shares this fixture with IAM. The application’s login limits are unchanged.
- `npm run erp:route-check` passed all 75 route tests.
- The separate scan and chat media rerun passed all six browser tests.

`e2e/iam-home.spec.js` uses the two-project fixture and verifies server values, chart bars, project switching, keyboard selection, filters, deep links, empty results and denied navigation. `e2e/iam-pages.spec.js` checks the standalone heading separately from the menu label. The repository does not contain `e2e/cls-page-helpers.js`. Its existing `everySize` and `review` helpers check console errors, page overflow, 44 px controls and text fit at regular and XL sizes.

## Review notes

The reference PNGs were unavailable. The implementation follows the written layout, the existing work-desk kit and the repository’s five-slot phone bar with the camera in the toolbar. A direct comparison with the design pictures remains unavailable.

The current Users page has no grant action. The assignment record has no advance, attachment, comment or reminder action. The dashboard therefore omits Give access, Next step, Photo and Remind buttons. It shows the next step as text and opens each access request in Assignments. Authorized approvers can still act in the existing approvals workspace.

## Screenshots

All captures use the seeded test server. Viewport images include the shared frame. Full-page images show the expanded detail, both project groups and the role chart.

| Width | Dashboard | Expanded request | Unused accounts |
| --- | --- | --- | --- |
| 360 px | [Viewport](fresh-ui/029/home-viewport-360.png) · [Full](fresh-ui/029/home-360.png) | [Viewport](fresh-ui/029/record-viewport-360.png) · [Full](fresh-ui/029/record-360.png) | [Viewport](fresh-ui/029/unused-viewport-360.png) · [Full](fresh-ui/029/unused-360.png) |
| 390 px | [Viewport](fresh-ui/029/home-viewport-390.png) · [Full](fresh-ui/029/home-390.png) | [Viewport](fresh-ui/029/record-viewport-390.png) · [Full](fresh-ui/029/record-390.png) | [Viewport](fresh-ui/029/unused-viewport-390.png) · [Full](fresh-ui/029/unused-390.png) |
| 768 px | [Viewport](fresh-ui/029/home-viewport-768.png) · [Full](fresh-ui/029/home-768.png) | [Viewport](fresh-ui/029/record-viewport-768.png) · [Full](fresh-ui/029/record-768.png) | [Viewport](fresh-ui/029/unused-viewport-768.png) · [Full](fresh-ui/029/unused-768.png) |
| 1280 px | [Viewport](fresh-ui/029/home-viewport-1280.png) · [Full](fresh-ui/029/home-1280.png) | [Viewport](fresh-ui/029/record-viewport-1280.png) · [Full](fresh-ui/029/record-1280.png) | [Viewport](fresh-ui/029/unused-viewport-1280.png) · [Full](fresh-ui/029/unused-1280.png) |

Visual approval: approved by the owner
