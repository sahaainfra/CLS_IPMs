# CLS Infra full-stack status

Prompt 008 · Step 00 foundation

Before prompt 002 none of the sixteen server module folders, the database platform, migrations, server entry points or server registry existed. The existing seeds/demo/index.js returned an in-memory Map. The new seed runner reuses it and its three registered task loaders.

| Module | Server folder present | Routes | Tables present | Development flags | Demo rows present |
| --- | --- | ---: | --- | --- | --- |
| core | yes | 21 | core_migrations, core_companies, core_feature_flags, core_demo_records, core_audit, core_revisions, core_revision_lines, core_revision_reasons, core_files, core_file_meta, core_record_files, core_file_uploads, core_photo_purposes, core_audit_chain, core_number_series, core_number_counters, core_number_issues | ff.core.p0103, ff.core.revisions, ff.core.files and ff.core.numbering ON | yes |
| iam | yes | 13 | iam_roles, iam_users, iam_policy, iam_assignments, iam_sessions, iam_devices, iam_challenges, iam_backup_codes, iam_limits | ff.iam.p0203 ON | yes |
| ui | yes | 7 | ui_work_items | ff.ui.p0307 and ff.ui.home ON | yes |
| eng | yes | 10 | wf_definitions, wf_instances, wf_tasks, wf_history, wf_matrix, wf_authority_limits, wf_delegations, wf_requests, wf_outbox, wf_activations | ff.workflow.protocol ON | yes |
| msg | no | 0 | — | — | no |
| hr | no | 0 | Shared demo records | ff.hr.p0701 ON | yes |
| pay | no | 0 | — | — | no |
| mdm | no | 0 | — | — | no |
| plant | no | 0 | — | — | no |
| rmc | no | 0 | — | — | no |
| est | no | 0 | — | — | no |
| proj | no | 0 | Shared demo records | — | yes |
| ctr | no | 0 | — | — | no |
| bud | no | 0 | — | — | no |
| plan | no | 0 | — | — | no |
| fin | no | 0 | — | — | no |

Routes count registered handlers for a seeded development instance. Demo rows mean stored SQLite records after the seed runs. In-memory UI samples alone are excluded. The two projects and eighteen module tasks are held in core_demo_records. Prompt 002 user snapshots may remain on upgraded databases. Authentication reads only iam_users. There are 27 demo users with 37 assignments. See [flag values](FLAGS.md) and [database changes](DB_CHANGES.md).

The [personal dashboard](../../audit-reports/008-module-home-and-needs-you.md) uses GET /api/v1/ui/home for Home and My Work. GET /api/v1/ui/home/needs-you returns the open subset and totals. Both accept projectId=all or a permitted project code. Further modules register their dashboards separately.

The [numbering service](../../audit-reports/007-number-series-and-codes.md) adds one read-only preview route. Owning modules issue numbers in the transaction that saves the record. The My work screen shows the available item or machine previews for authorized users.

The files service adds thirteen core handlers and five UI handlers for documents, history and QR resolution. See [files and photos](../../audit-reports/006-files-photos-audit.md) for storage, permissions and offline delivery.

The core count includes four revision reads and two demo-only owner writes. See [the revision report](../../audit-reports/005-revision-mode.md) for the integration contract and examples.

## Startup

Use Node 24 or later. Install dependencies with `npm ci`. Copy `.env.example` to `.env` for local settings. Set ERP_DEMO_SEED=true only for an isolated local demo with a sample password in DEMO_PASSWORD. The default switch is false. Keep .env and the database private.

- `npm run dev` starts Express on port 3000 and Vite on 5173 by default. Vite proxies /api to Express. Development and test apply migrations before listening. The opted-in demo seed runs after migrations.
- `npm start` starts the API only. Staging and production require an explicit `npm run migrate` before startup and reject demo seeding.
- `npm run migrate` applies pending migrations. `npm run migrate:down` reverts one migration. Use a scratch database for rollback checks.
- `npm run seed:demo` seeds CLS Infra, nine audited company flags, both projects, demo logins, then the core, IAM and HR work items, two approval examples, two project estimate histories 39 number series and four personal tasks and alerts. The same seed on unchanged data writes zero rows.
- GET /api/v1/health returns the database state and migration count. See [IAM operations](IAM.md) for sessions, user IDs and recovery. Staging and production require a 32-byte hexadecimal AUTH_KEY and keep IAM disabled under the foundation flag rules.
- Use `npm run erp:permission-audit` and `npm run erp:db-lint` to check registered routes, roles, keys and indexes.

## Checks

Run `npm run erp:migration-check`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run erp:route-check`. The unit tests run before the Playwright suite. The browser checks use system Chromium or the browser installed by Playwright.
