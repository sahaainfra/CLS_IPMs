# 051J · Super Admin, IT requisitions and backups

## Server

Migration `20261220050800_ops_super_admin` has up and down scripts. It adds `kind_detail`, `details`, `state`, `evidence`, `fulfilled_by` and unique `source_ref` to the existing access request. Users gain a requisition and staff link. Assignments gain expiry, site and requisition references. The new tables carry the eight audit columns.

| Table | Purpose |
| --- | --- |
| iam_transfer_events | Source project, destination, user and last day |
| ops_backup_schedules | Frequency, policy defaults and selected storage alias |
| ops_backups | Request key, cadence, period, reason, size, digest, status and retention history |
| ops_backup_checks | Verification, download and quarterly restore evidence |
| ops_restore_requests | Download and restore decisions and one-use receipts |

The new `ff.ops.super` flag follows the repository's environment policy. Direct IAM writes remain blocked even when the screens are hidden. The monthly schedule and `iam.opt.requisition_only` are compulsory. Demo seeding adds separate it.admin and super.admin accounts. Existing ITADM and SYSADM rights are unchanged.

| Method and path under /api/v1 | Permission |
| --- | --- |
| GET /admin/super/home | admin.super.view |
| GET /iam/requisitions | iam.requisition.view |
| POST /iam/requisitions | iam.requisition.raise |
| POST /iam/requisitions/:id/fulfil | iam.requisition.fulfil |
| GET /ops/backups | admin.super.view |
| POST /ops/backups/run | ops.backup.run |
| POST /ops/backups/location | ops.backup.run |
| POST /ops/backups/schedule | ops.backup.run |
| POST /ops/backups/:id/verify | ops.backup.run |
| POST /ops/backups/:id/download-request | ops.backup.download |
| POST /ops/backups/:id/download | ops.backup.download |
| GET /ops/restores | admin.super.view |
| POST /ops/restores | ops.restore.request |
| POST /ops/restores/:id/test | ops.restore.request |

The IT_REQUISITION chain uses HR as the reviewing department head and Commercial for HR-raised requests, then PD or Director by risk. Money limits always require the Director. Only an independent ITADMIN can fulfil with a checklist and evidence. The service updates actual user or assignment records, invalidates affected credentials, writes personal work notices for accessible accounts and emits `iam.requisition.fulfilled`. New logins and password resets use the existing recovery flow. A cleared HR exit with a linked account or a fulfilled transfer produces a removal request on the last day. Step 24 has no emergency override provider yet. Direct grants stay blocked.

## Backup operations

Provision a dedicated company database. Mount a private 32-byte binary key outside the repository and file store, readable only by the service account. Set `OPS_BACKUP_KEY_FILE` to that absolute path. Set `OPS_BACKUP_ROOT` for the local archive folder and `OPS_BACKUP_TARGETS` to a JSON object mapping storage aliases to existing absolute directories on another volume. IT selects an alias in Backups. Deployment must confirm physical independence and durability. The service checks filesystem device IDs. No deployment keys, durable volumes or production data were supplied.

The scheduler runs on server startup and every minute outside tests. Default monthly day 1 at 02:00 IST, weekly Sunday on and daily off. Director-approved OPS_POLICY writes the ops.backup parameters and weekly or daily options. A pre-close operation also runs for MIS. Failures alert IT, then Super Admin and Director the next morning. After correcting storage or key settings, select the missed-month action and enter a reason.

The archive contains a SQLite VACUUM INTO snapshot, file store, timestamp, sizes, migration ID, per-table counts and SHA-256 hashes. Both AES-256-GCM copies must authenticate, extract, pass integrity checks and match row counts. OPS_DOWNLOAD needs Super Admin approval. OPS_RESTORE needs Super Admin and Director approval and writes only a disposable test copy. Quarterly test evidence is retained. A live replacement, storage connectors and Step 29 disaster recovery remain outside this change. The tests used temporary volumes and a disposable key. Backups are synchronous and should be timed against production volumes before deployment.

## Screens and integration

- `src/client/modules/ops/index.js` declares the three pages.
- `Pages.jsx` shows company metrics with drill-downs, request forms, approval links, evidence, schedule controls and history.
- `labels.js` supplies English and Telugu labels. `ops.css` uses compact grids and existing tokens.
- `AppShell.jsx` loads the pages in the shared frame. The existing five navigation slots are unchanged.
- The shared profile shows active account roles. Workflow review displays the request details and the Administration dashboard shows the monthly warning.
- The system panel reports the runtime version and migration level. Error and slow API samples cover this process since startup, capped at the latest 500 events. The reference PNG was absent.

## Verification

All six IT and backup checks passed, including HR joiner provisioning, a last-day transfer, two-person download, stepped restore approval, interruption alerts and changed-copy detection. The three browser projects passed across 360, 390, 768 and 1280 px with enlarged text, including navigation into approval review.

Migration and repeat demo seed passed. The second seed wrote zero rows. Integrity, foreign keys, audit chain, 53 checksums, 137 tables, 32 roles and 90 permissions passed. All 59 migration tests passed. ESLint and TypeScript passed.

## Combined checks

- All 58 migrations applied. The second demo seed wrote zero rows. Database integrity, foreign keys, migration checksums and audit chains passed.
- Schema lint checked 138 tables. Permission audit matched 415 method and path pairs across 32 roles and 90 permissions.
- The 59 migration checks and 166 unit and integration tests passed. The migration tests are part of the full unit suite.
- ESLint, TypeScript, the production build and the JavaScript bundle budget passed.
- All 261 browser checks passed including reruns. The first pass had 258 successes. The mobile OTP check was isolated from shared cooldown state, the standalone Payroll link was fixed, and the HR navigation check was rerun after a page reload interrupted it.

## Screenshots

![super-admin at 360 px](fresh-ui/051J/super-admin-360.png)
![super-admin at 390 px](fresh-ui/051J/super-admin-390.png)
![super-admin at 768 px](fresh-ui/051J/super-admin-768.png)
![super-admin at 1280 px](fresh-ui/051J/super-admin-1280.png)
![it-requisitions at 360 px](fresh-ui/051J/it-requisitions-360.png)
![it-requisitions at 390 px](fresh-ui/051J/it-requisitions-390.png)
![it-requisitions at 768 px](fresh-ui/051J/it-requisitions-768.png)
![it-requisitions at 1280 px](fresh-ui/051J/it-requisitions-1280.png)
![backups at 360 px](fresh-ui/051J/backups-360.png)
![backups at 390 px](fresh-ui/051J/backups-390.png)
![backups at 768 px](fresh-ui/051J/backups-768.png)
![backups at 1280 px](fresh-ui/051J/backups-1280.png)

Visual approval: pending with the owner
