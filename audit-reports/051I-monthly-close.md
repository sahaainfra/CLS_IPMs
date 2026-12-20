# 051I · Monthly MIS close

The scheduler opens the preceding month and uses configured reminder, escalation and due days with the company holiday calendar. The server registers HR and payroll checks. The board lists owners, superiors, days late and open lines. Submission requires a reason for each open line. Independent reviewers approve MIS_DEPT_CLOSE before figures are frozen. Auto-close preserves outstanding items as provisional. Snapshot hashes identify changed figures. Adjustments to a closed month use MIS_ADJUSTMENT for the following period.

The board and history use GET `/api/v1/core/mis-close` and GET `/api/v1/core/mis-close/history`. Under that prefix, POST `items/:id/finalise`, POST `items/:id/adjust` and POST `alerts/:id/read` handle submission, correction and recipient acknowledgement. The gate is `ff.core.p0104`. Board access uses `core.misclose.view` and Director policy approval uses `core.misclose.admin`. Options include escalation and automatic close. The event `mis.close.intimation` records intended recipients and channels. The bell and personal work use server records.

## Scope and dependencies

The Stores example exists only in the isolated browser fixture. Live departments register checks through `registerCloseItem` as their modules ship. The fixture uses a controlled date to show HR Final and Stores Late. External mail and chat delivery are pending transport integration in prompt 330. The snapshot is frozen here. Module-wide period locks, reopening and the final MIS pack belong to later prompts. The calendar runs while the server is running.

## Database

The migration pair is `migrations/20261220050700_monthly_close.up.sql` and `migrations/20261220050700_monthly_close.down.sql`. The up script installs the change. The down script reverses it. Both are tracked in `docs/erp/DB_CHANGES.md`.

Each table includes id, company_id, created_at, created_by, updated_at, updated_by, deleted_at and version. The additional columns follow.

- `mis_adjustments` — period, item_id, reason, record, old_figures, new_figures, state

- `mis_close_items` — period, department, module, code, title, project_id, owner, superior, state, checks

- `mis_defaults` — code, setting

- `mis_escalations` — item_id, recipient, stage, read_at, delivery

- `mis_periods` — period, dept_due, final_due, state

- `mis_snapshots` — item_id, stage, figures, hash

- `mis_submissions` — period, department, project_id, reasons, figures

## Files

- `src/server/modules/updates/close.js` — Handles calendar settings, checks, escalation, snapshots and adjustments.

- `src/server/index.js` — Runs scheduled updates on startup and at one-minute intervals outside tests.

- `src/server/app.js` — Connects the resolvers and IAM verification.

- `src/server/modules/registry.js` — Registers tables and mounts the routes.

- `src/server/platform/workflow/chains.js` — Supplies company and project close steps.

- `src/server/modules/ui/routes.js` — Adds a scoped summary to the personal home feed.

- `src/client/modules/ui/LaunchpadPage.jsx` — Opens the close board from Home.

- `src/client/modules/updates/Pages.jsx` — Shows periods, open lines, review history, settings and corrections.

- `src/client/modules/updates/Dashboard.jsx` — Shows the shared month-close block.

- `e2e/personal-fixture.js` — Accepts a test-only data setup and clock.

- `e2e/two-projects-fixture.js` — Passes the fixture clock to the isolated application.

- `tests/mis-close.test.js` — Checks dates, refusals, approvals, alerts and immutable figures.

- `e2e/mis-close.spec.js` — Tests the matrix, mobile reason form and submission.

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

[mis-close-1280](fresh-ui/051I/mis-close-1280.png)

[mis-close-360](fresh-ui/051I/mis-close-360.png)

[mis-close-390](fresh-ui/051I/mis-close-390.png)

[mis-close-768](fresh-ui/051I/mis-close-768.png)

Visual approval: pending with the owner
