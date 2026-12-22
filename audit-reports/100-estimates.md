# Estimates dashboard · Prompt 100

## Server and data

| Change | Result |
|---|---|
| Migration `20261222021800_est_home` | Adds the dashboard feature and indexed allocations. Rollback retains audited amounts, restores navigation and removes the new flag defaults. |
| `est_cost_allocations` | Holds one integer paise amount per company, project, estimate and category. Demo percentages are applied to the priced item subtotal. Re-pricing preserves the shares. |
| `ui_navigation_entries` | Reuses the Estimates placeholder for `/est/home`, groups the existing rate library with it and adds four hidden destinations. |
| `core_feature_flags` | Adds `ff.est.p0901` for development, test and demo. Requires the Estimates register and the Item Master register. |
| `ui_work_items` | Receives assigned work through the existing service and closes it on a terminal decision. |
| `est_documents` | Creates numbered draft estimates and updates selling paise only on eligible re-pricing. |
| `est_items` | Reads prices and released revisions and updates affected item prices atomically. |

All API routes use the `/api/v1` prefix.

| Route | Behaviour |
|---|---|
| GET /est/home | Project-scoped tiles, explanations, comparisons, work and approval states, status chips, rate summaries and permission-filtered chart. |
| GET /est/estimates | Lists, filters, direct records, BOQ lines, analysis resources and machine rate reviews. |
| GET /est/estimates/:id/resources | Returns the same authorised cost allocation and percentage calculation used by the dashboard. |
| POST /est/estimates | Validates and creates a numbered, assigned draft with a retry key. |
| POST /est/estimates/:id/reprice | Checks edit rights, version and document state before using released revisions. Replays the receipt on retries. |
| GET /est/register | Detects released version and published rate changes and omits restricted cost fields. |
| GET /est/rates | Filters materials, machines, plant and labour while preserving plant and period filters. |
| GET /ui/launchpad | Aggregates open and late work from the same scoped records. |
| GET /ui/home/needs-you | Includes eligible assignments and approval tasks with module gates. |
| GET /ui/navigation | Enforces the dashboard flag, dependencies, project access and destination rights. |

The existing file service resolves `est_document` for editable BOQs and estimates. The print service authorises `est-dashboard` using the shared project sign-off chain. The samples carry the generated-by name and leave approval and authorisation blank for an unsigned snapshot.

### Server verification

All five tests in `tests/est-home.test.js` passed. They cover project counts and drill-downs, chart amounts and labels, work and launchpad integration, cost masking, 403 responses, a changed published price, validation, stale versions, retries, draft creation and disabling the feature.

| Project | In progress | Unpriced | Out of date | Waiting | Materials / Labour / Machinery / Concrete / Other (%) |
|---|---:|---:|---:|---:|---|
| Both | 4 | 29 | 9 | 3 | One bar per project |
| Lakeview Residency | 2 | 14 | 3 | 2 | 58 / 17 / 7 / 9 / 9 |
| NH-44 Bridge Package | 2 | 15 | 6 | 1 | 52 / 12 / 16 / 11 / 9 |

The six main work rows exclude supporting documents. The waiting list includes submitted analyses and estimates. Shared client BOQ lines count once. A checked rate review only affects freshness when its price is published. Submitted estimates stay locked. Re-pricing uses a newer released analysis and leaves changes to unpublished analyses pending.

## Files changed

| File | Change |
|---|---|
| `docs/erp/DB_CHANGES.md` | Describes migration and rollback. |
| `docs/erp/FLAGS.md` | Records defaults and dependency flags. |
| `docs/erp/NAMES_MAP.md` | Maps dashboard conventions, cost permissions and source data. |
| `docs/erp/PERMISSION_BASELINE.json` | Grants cost visibility to EST, COMMGR, PD and DIR, editing to EST, and analysis access to EST and COMMGR. |
| `e2e/est-home.spec.js` | Exercises responsive layouts, project switching, links, document actions, exports, photos and restricted accounts. |
| `migrations/20261222021800_est_home.down.sql` | Restores previous entries and retains cost records. |
| `migrations/20261222021800_est_home.up.sql` | Provisions the feature, navigation, allocation table and indexes. |
| `scripts/permission-audit.mjs` | Registers the five additional method and route pairs. |
| `seeds/demo/est.js` | Adds service-based allocations and work assignments on new and existing demo databases. |
| `src/client/modules/est/Records.jsx` | Provides draft creation, filtered lists and estimate, BOQ, analysis and review details. |
| `src/client/modules/est/api.js` | Connects creation, re-pricing and resource reads to the real API. |
| `src/client/modules/est/est.css` | Styles compact tiles, inline details, rate links and stacked bars using design tokens. |
| `src/client/modules/est/home/EstHomePage.jsx` | Composes the shared dashboard with icons, margin details, actions, rates and accessible charts. |
| `src/client/modules/est/home/homeConfig.js` | Sets labels, order, targets and number and row formatting. |
| `src/client/modules/est/index.js` | Registers lazy pages with Estimates home first. |
| `src/client/modules/est/labels.js` | Supplies Telugu labels and Indian currency formatting. |
| `src/client/modules/rmc/Library.jsx` | Extends the existing rate library with category navigation and restricted price display. |
| `src/client/modules/updates/Dashboard.jsx` | Adds category names and percentages to chart rows in snapshots. |
| `src/client/platform/shell/AppShell.jsx` | Resolves legacy URLs and registers dashboard routes and breadcrumbs. |
| `src/client/platform/shell/ShellParts.jsx` | Maps the commercial group icon to a calculator. |
| `src/client/platform/workdesk/DetailPanel.jsx` | Accepts a record-specific next step and additional authorised facts. |
| `src/client/platform/workdesk/ModuleHome.jsx` | Supports a custom sidebar and phone action when chart access is restricted. |
| `src/client/platform/workdesk/ScopedHome.jsx` | Supports an optional record title renderer. |
| `src/client/platform/workdesk/WorkList.jsx` | Enables the work list heading for Estimates. |
| `src/server/modules/core/flags.js` | Includes the dashboard gate in demo provisioning. |
| `src/server/modules/core/reports.js` | Checks permissions and flags for dashboard downloads. |
| `src/server/modules/est/home.js` | Builds the project dashboard, file policy, record views and cost breakdown. |
| `src/server/modules/est/index.js` | Mounts handlers and file targets and closes terminal work. |
| `src/server/modules/est/library.js` | Masks restricted prices while retaining authorised plant handoffs. |
| `src/server/modules/est/provision.js` | Shares record links, work tracking, subtotal calculations and cost allocation writes. |
| `src/server/modules/est/routes.js` | Routes scoped queries and idempotent write requests. |
| `src/server/modules/est/service.js` | Computes freshness from live records, masks costs and applies released revisions. |
| `src/server/modules/ui/home.js` | Hides Estimates work when its module gates are disabled. |
| `src/server/modules/ui/navigation.js` | Checks dependency gates and adds Telugu navigation labels. |
| `src/server/modules/ui/routes.js` | Loads scoped Estimates counts on the launchpad. |
| `tests/est-home.test.js` | Verifies totals, access, price changes, retries, configuration and flag behaviour. |
| `tests/foundation-start.test.js` | Checks the new migration, flag and additional audit entries. |

## Final checks

| Command | Result |
|---|---|
| `npm run migrate` | All 82 migrations applied on a fresh database. Also upgraded a copy of the previous 81-migration demo. |
| `npm run seed:demo` twice | Fresh database wrote 61,160 rows including audit, then zero. Previous demo copy wrote 48, then zero. |
| `npm run erp:migration-check` | 59 passed. |
| `npm run erp:db-check` | Integrity, foreign keys, schema, migration checksums and company audit chain verified on both databases. |
| `npm run erp:db-lint` | 203 tables checked. |
| `npm run erp:permission-audit` | 581 method and route pairs, 34 roles and 128 permissions. |
| `npm run lint` and `npm run typecheck` | Both passed. |
| `npm run build` and `npm run erp:bundle-budget` | Built and passed the JavaScript chunk budget. |
| `npm test` | 263 unit and integration tests and 336 Playwright tests passed. |
| `npm run erp:route-check` | 222 passed. |
| `npx playwright test e2e/est-home.spec.js` | 3 projects passed at four widths, with normal and XL text, 44 px targets, overflow and browser error checks. |
| `GET /api/v1/health` | API and database OK with 82 migrations. |

## Review notes

The three source mockups were absent from the attachments and checkout. Layout follows the written brief and the shared workdesk. The existing dashboard standard displays the budget placeholder until the Step 12 ledger is available. No Estimates reminder service exists, so there is no Remind button. The linked pages support this dashboard's operations. The larger Estimates page set is scheduled separately.

The repository did not define the requested dashboard flag or cost and edit permissions. The role mapping above is an implementation decision for review. Resource percentages use the supplied demo splits. The chart reads stored allocations and shows an empty state for an estimate without allocations.

## Owner screenshots

![Estimates at 360 × 740](fresh-ui/09-est/home-360.png)

![Estimates at 390 × 844](fresh-ui/09-est/home-390.png)

![Estimates at 768 × 1024](fresh-ui/09-est/home-768.png)

![Estimates at 1280 × 800](fresh-ui/09-est/home-1280.png)

| View | 360 | 390 | 768 | 1280 |
|---|---|---|---|---|
| Dashboard | [360 px](fresh-ui/09-est/home-360.png) | [390 px](fresh-ui/09-est/home-390.png) | [768 px](fresh-ui/09-est/home-768.png) | [1280 px](fresh-ui/09-est/home-1280.png) |
| Selected estimate | [360 px](fresh-ui/09-est/detail-360.png) | [390 px](fresh-ui/09-est/detail-390.png) | [768 px](fresh-ui/09-est/detail-768.png) | [1280 px](fresh-ui/09-est/detail-1280.png) |
| Rates and resource mix | [360 px](fresh-ui/09-est/chart-360.png) | [390 px](fresh-ui/09-est/chart-390.png) | [768 px](fresh-ui/09-est/chart-768.png) | [1280 px](fresh-ui/09-est/chart-1280.png) |

Visual approval: approved by the owner
