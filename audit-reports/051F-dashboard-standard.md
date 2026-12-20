# 051F · Shared dashboard standard

The Company, Users and access, and HR home APIs now pass their scoped results through the same dashboard service. Alerts precede the tiles. The next blocks show the as-of time, formula and filters, budget slot, approvals by age, previous-day activity, work and charts. A close summary appears where the reader can see close items. The comparison includes the previous value, direction word and difference. The server retains daily samples separately by company, reader, module and selection.

Existing GET routes under `/api/v1` serve `core/home`, `iam/home` and `hr/home`. Existing POST `core/report-signoffs` records the export and adds the sign-off section. No new route, base permission or module gate is required. The settings under `ui.opt.dash_*` go through the shared policy approval. The tile test opens the HR missing-proofs list and compares the count with rendered records.

## Scope and dependencies

Comparison starts once a prior-month sample exists for the same reader and selection. Until the budget service arrives in Step 12, the screen identifies when budget data will be available. The PDF and workbook contain the selected figures and filter information in the common print format. Their appearance follows the report kit.

## Database

The migration pair is `migrations/20261220050400_dashboard_standard.up.sql` and `migrations/20261220050400_dashboard_standard.down.sql`. The up script installs the change. The down script reverses it. Both are tracked in `docs/erp/DB_CHANGES.md`.

Each table includes id, company_id, created_at, created_by, updated_at, updated_by, deleted_at and version. The additional columns follow.

- `ui_dashboard_downloads` — module, scope, as_of, filters, format

- `ui_home_samples` — module, scope, reader, day, tiles

## Files

- `src/server/platform/widgets/home.js` — Extends buildHome after permission filtering.

- `src/server/modules/updates/dashboard.js` — Builds the common figures, formulas and time windows.

- `src/server/modules/core/home.js` — Supplies scoped company data.

- `src/server/modules/iam/home.js` — Supplies scoped access data.

- `src/server/modules/hr/home.js` — Supplies scoped workforce data.

- `src/server/modules/core/reports.js` — Adds dashboard report permissions and logs downloads.

- `src/client/platform/workdesk/ModuleHome.jsx` — Inserts the shared panels and comparison text.

- `src/client/platform/workdesk/ScopedHome.jsx` — Keeps the previous value on each tile.

- `src/client/modules/updates/Dashboard.jsx` — Displays the blocks and generates sign-off reports.

- `e2e/cls-page-helpers.js` — Adds tileMatchesList and four-width review checks.

- `tests/home-standard.test.js` — Checks scope, optional blocks and Director approval.

- `e2e/home-standard.spec.js` — Checks all three module homes, list counts and dashboard downloads.

- `src/client/modules/updates/labels.js` — Supplies shared English and Telugu text.

- `src/client/modules/updates/updates.css` — Keeps the shared panels compact and enforces minimum touch sizes.

- `src/server/modules/updates/index.js` — Registers the service and the settings protocol.

- `src/server/modules/updates/store.js` — Resolves company, user, project and audit context.

## Verification

- The fresh demo database applied 52 migrations. Reseeding wrote zero additional rows. Integrity, foreign keys, checksums and the company audit chain passed.
- The migration suite passed 59 checks. Database lint checked 132 tables. The permission audit checked 26 IAM routes, 30 roles and 83 permissions.
- Lint, type checking, production build and bundle limits passed. The API smoke walk passed 68 HTTP checks.
- Focused browser checks covered 360, 390, 768 and 1280 px, standard and enlarged text, page width and touch targets.
- The final unit run passed 151 tests. The full browser run passed 250 of 252 on the first run. The tablet HR home and mobile designation and site-proof tests both passed on fresh servers. A separate desktop export rerun also passed.
- The separate final route suite passed all 141 checks, including both HR cases. The HTML review files loaded all 32 screenshots with zero horizontal overflow at each of the four widths.

## Screenshots

[core-home-1280](fresh-ui/051F/core-home-1280.png)

[core-home-360](fresh-ui/051F/core-home-360.png)

[core-home-390](fresh-ui/051F/core-home-390.png)

[core-home-768](fresh-ui/051F/core-home-768.png)

[home-standard-1280](fresh-ui/051F/home-standard-1280.png)

[home-standard-360](fresh-ui/051F/home-standard-360.png)

[home-standard-390](fresh-ui/051F/home-standard-390.png)

[home-standard-768](fresh-ui/051F/home-standard-768.png)

[iam-home-1280](fresh-ui/051F/iam-home-1280.png)

[iam-home-360](fresh-ui/051F/iam-home-360.png)

[iam-home-390](fresh-ui/051F/iam-home-390.png)

[iam-home-768](fresh-ui/051F/iam-home-768.png)

Visual approval: pending with the owner
