# 009 · Step 00 foundation check

The API walk completed both approval cycles on the same Lakeview estimate. Rev 1 replaced Rev 0 after all three approvals and increased the estimate by ₹20,000. A site photo attached after approval appears in the record audit. All five personal work lists matched their totals.

## Database and API

A new SQLite file received all 10 migrations. The first seed wrote 705 rows including audit entries. The second wrote zero. A repeat migration found nothing pending. The database checker verified the schema, migration checksums, foreign keys, SQLite integrity and audit chain on the fresh database and the existing development database. Separate temporary copies with a changed checksum, unexpected table, broken audit chain and invalid foreign key each failed the check as expected.

The [foundation status](../docs/erp/CLS_FULLSTACK_STATUS.md) lists 51 demo route pairs and 37 tables. Its route list matched the mounted Express router. Its table list matched the module registry and migrated schema. There are no new deployed routes, tables, permissions, feature flags or events in 009.

Run `node scripts/fullstack_smoke.mjs` with the project dependencies installed. The script uses a temporary local test server with its own in-memory database and disposable uploads. Each login has separate session cookies. A test-only adapter calls the existing owner services to submit a fresh estimate and open its first revision. The application handles all workflow actions, reads, revision submission, uploads and attachments. The generated test JPEG uses the same illustrated delivery truck as the record files browser test and synthetic GPS coordinates. Padma L has permission to preview the item code. Two successive previews returned the same value.

## Smoke walk output

```text
Signed in as Kavitha N
LVR-A-SMOKE-0 submitted by Kavitha N
LVR-A-SMOKE-0 cycle 1 Ramesh P approve SUBMITTED
LVR-A-SMOKE-0 cycle 1 Lakshmi V return Please check the earthwork rate
Kavitha N resubmitted for cycle 2
LVR-A-SMOKE-0 cycle 2 Ramesh P approve SUBMITTED
LVR-A-SMOKE-0 cycle 2 Lakshmi V approve SUBMITTED
LVR-A-SMOKE-0 cycle 2 Mahesh R approve APPROVED
Protocol confirmed both cycles and the return remark
LVR-A-SMOKE-1 cycle 1 Ramesh P approve SUBMITTED
LVR-A-SMOKE-1 cycle 1 Lakshmi V approve SUBMITTED
LVR-A-SMOKE-1 cycle 1 Mahesh R approve APPROVED
Rev 0 superseded by Rev 1. Difference 2000000 paise
GPS photo uploaded and attached to Rev 1. Audit confirmed attachment by Kavitha N
Padma L previewed CEM-00020 without consuming it
Kavitha N Needs you 0 late 0
Ramesh P Needs you 2 late 0
Lakshmi V Needs you 1 late 0
Mahesh R Needs you 2 late 1
Padma L Needs you 0 late 0
PASS Foundation API walk and audit chain
```

## Checks

| Command | Result |
| --- | --- |
| `npm run migrate` and `npm run seed:demo` twice | Passed on a fresh database |
| `npm run erp:migration-check` | 58 foundation tests passed |
| `npm run erp:db-lint` and `npm run erp:db-check` | 37 tables checked, integrity checks passed |
| `npm run lint` and `npm run typecheck` | Passed |
| `npm test` | 73 unit tests and 99 browser tests passed |
| `npm run erp:route-check` | 42 passed |
| `npm run erp:permission-audit` | Passed for 30 roles and 50 permissions |
| `node scripts/fullstack_smoke.mjs` | Passed |
| Playwright approval-protocol, revision-parts and record-files specs | 9 passed |
| `npm run build` | Passed with a Vite warning for a JavaScript chunk over 500 kB |

The foundation tests are part of the unit suite. Route and shared component runs repeat selected browser tests. The counts overlap.

## Screen review

The three existing browser specs now save screenshots in `audit-reports/fresh-ui/009/` when `FOUNDATION_SHOTS=1`. These are the standard demo screens. Their seeded estimate has a ₹50,000 change. The isolated smoke estimate above uses a ₹20,000 change. No application layout or branding changed.

```sh
FOUNDATION_SHOTS=1 npx playwright test e2e/approval-protocol.spec.js e2e/revision-parts.spec.js e2e/record-files.spec.js
```

| Screen | 360 × 740 | 390 × 844 | 768 × 1024 | 1280 × 800 |
| --- | --- | --- | --- | --- |
| Approval protocol | [360](fresh-ui/009/protocol-360.png) | [390](fresh-ui/009/protocol-390.png) | [768](fresh-ui/009/protocol-768.png) | [1280](fresh-ui/009/protocol-1280.png) |
| Revision history | [360](fresh-ui/009/history-360.png) | [390](fresh-ui/009/history-390.png) | [768](fresh-ui/009/history-768.png) | [1280](fresh-ui/009/history-1280.png) |
| Compare revisions | [360](fresh-ui/009/compare-360.png) | [390](fresh-ui/009/compare-390.png) | [768](fresh-ui/009/compare-768.png) | [1280](fresh-ui/009/compare-1280.png) |
| Record files | [360](fresh-ui/009/files-360.png) | [390](fresh-ui/009/files-390.png) | [768](fresh-ui/009/files-768.png) | [1280](fresh-ui/009/files-1280.png) |
| Site photo preview | [360](fresh-ui/009/preview-360.png) | [390](fresh-ui/009/preview-390.png) | [768](fresh-ui/009/preview-768.png) | [1280](fresh-ui/009/preview-1280.png) |

Visual approval: approved by the owner
