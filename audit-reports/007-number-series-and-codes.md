# 007 · Number series, document numbers and codes

Open **My work** in the signed-in CLS Infra demo. A master data steward such as `padma.l` sees the next item code. A plant supervisor such as `ganesh.p` sees the next machine code. Switch series or refresh to check the current preview. Only the owning save can issue a number.

## Existing work and scope

The checkout contained an administration draft form, its local persistence test and `core.numbering.view`. No operational numbering tables, server allocator, shared format helper or CodeCard were present. The existing draft form stays local and cannot issue numbers. The new component uses the existing work desk. No page was added.

## Database and integration

Migration files in `migrations/` are `20261218190000_core_numbering.up.sql` and `20261218190000_core_numbering.down.sql`. All three tables have id, company_id, created_at, created_by, updated_at, updated_by, deleted_at and version.

| Table | Additional fields | Purpose |
|---|---|---|
| core_number_series | series, prefix, format, next_no, padding, reset, create_permission | One definition per company and key. Prefixes are unique within a company. |
| core_number_counters | series_id, project_scope, fy_scope, next_no | Independent counters when the format includes PROJECT or reset is YEARLY. |
| core_number_issues | counter_id, series_id, project_id, fy, sequence_no, number, request_key | Unique company number and unique counter sequence. Optional retry key scoped to company, creator and series. |

The down migration removes these tables and the new default and environment flag rows. Preserve the ledger before rollback to prevent reuse of numbers already printed.

- Use `ensureSeries(tx, definition)` during trusted module setup. The demo calls it in the existing guarded seed transaction. A repeated seed preserves counters. Default document padding is four. Item and machine padding is five.
- Call `issueNumber(tx, { companyId, series, projectId, actor, requestKey })` from the owning service inside its existing synchronous `transaction(db, ...)`. Supply the signed-in actor and the save's key for attribution and retry protection. The minimal internal call without an actor records system as the creator. Owners remain responsible for checking the save, deduplicating the whole document and storing the returned string as a unique company document number.
- SQLite takes the writer lock with BEGIN IMMEDIATE before reading a counter. The issue, counter change, record and audit entries commit together. A failed save rolls back the number. A committed issue remains in the ledger if the document is later voided. There is no release endpoint. SQLite is the active database. A future PostgreSQL adapter needs SELECT FOR UPDATE on the series before the counter read.
- Tokens are `{PREFIX}`, `{SEQ:n}`, `{FY}` and `{PROJECT}`. The financial year changes on 1 April in India. YEARLY requires the year in the format to avoid duplicate strings. NEVER keeps counting. Scoped counters begin at the configured series value. The unscoped series mirrors its counter. A five-digit prefix stops after 99999.
- Audit actions are `configure`, `advance`, `issue` and `change_prefix` in the existing company hash chain. The preview does no writes and emits no event.
- The server validates item and machine codes, two-digit WBS sections, optional three-digit activities and optional two-digit subactivities. WBS validation checks the supplied project. For example, LVR-A.03.004 and NH44-B.03.002.01 pass. LVR-A.3.4 fails. The WBS and ACT document series are separate from hierarchical reference and activity validation.
- The category owner calls `changeCategoryPrefix` with a usage check for imported items in the same transaction. An existing item or a prior issued code locks the prefix with HTTP 409. The Step 13 owner supplies `activityMaskForProject(companyId, projectId)`. Missing masks fail validation. The current mask convention uses A for an uppercase letter, # for a digit and X for either. Other characters are literal.

## API and permissions

`GET /api/v1/core/numbering/preview?series=item:CEM` accepts an optional projectId. PROJECT formats require it. Responses are private and uncached. The initial item example returns the following JSON.

```json
{"data":{"next":"CEM-00020","note":"Given when you send; may change if someone sends first"}}
```

The service checks sign-in, the feature flag, company, the owning create permission and project assignment. The existing numbering administration view permission alone grants no preview. The feature flag `ff.core.numbering` is enabled in development, test and the opt-in CLS demo. Staging and production stay disabled.

## Demo series and assumptions

There are 39 guarded series for CLS Infra, shared across Lakeview Residency and NH-44 Bridge Package. The initial examples are BUD-0007, BCR-0004, EST-0012, CEM-00020 and EXC-00004. Other counters start at one. No issues are created by the seed.

I checked the [reference role templates](https://github.com/sahaainfra/ERP_SAP-CLS/blob/a5283084a6701cff8f5ef2b9a78a0351b887fb30/src/server/platform/authz/templates.js) and [module index](https://github.com/sahaainfra/ERP_SAP-CLS/blob/a5283084a6701cff8f5ef2b9a78a0351b887fb30/docs/erp/PROGRESS.csv). Matching project, estimate, budget, budget change, schedule, plant log, contract and invoice create permissions use the corresponding reference roles. BOQ uses project version permissions. The local WBS create action uses the two WBS management roles. Daily reports use the site engineer role available in the local catalogue. The guarded demo seed upgrades existing WBS, BOQ, BCR and DPR series in place, audits the changes and preserves sequence positions.

The reference puts HR at Step 7 and equipment at Step 17. Prompt 007 places machines at Step 7. The reference cannot establish the exact later-step catalogue for this project. The remaining demo groupings, role mappings and activity mask convention are provisional. Which project-specific series, starting values and masks should replace the defaults when their owning steps arrive? The HR employee-create permission already existed. The other 19 create keys in the table were added for this step.

| Owning permission | Series | Roles |
|---|---|---|
| proj.project.create | PRJ | PCMGR, PD |
| proj.wbs.create | WBS | PLAN, PCMGR |
| hr.employee.create | EMP, ATT, LEV | HRMGR |
| pay.payroll.create | PAY | PAY, HRMGR |
| mdm.item.create | item:CEM, item:STL | MDSTEW |
| mdm.vendor.create | VEN, SUP | MDSTEW |
| plant.machine.create | machine:EXC, machine:TMX | PMSUP, PLANTMGR |
| plant.log.create | LOG, FUEL, MNT | PMSUP |
| rmc.batch.create | RMC, MIX, BAT, DC | BPIC |
| est.estimate.create | EST, RA | EST |
| proj.version.create | BOQ | QS, EST |
| ctr.contract.create | CTR, WO, SUB | COMMGR |
| bud.budget.create | BUD | PCMGR, QS |
| bud.change.create | BCR | PCMGR, PM |
| plan.schedule.create | SCH, ACT | PLAN |
| site.dpr.create | DPR | SE |
| proc.request.create | PR, MR, RFQ | SE, PM, SK, PROCIC |
| proc.order.create | PO | PROCIC, PROCMGR |
| inv.receipt.create | GRN, GR, MIN | SK |
| fin.invoice.create | INV, BILL | FINEX |

## Screen integration

| Client file under src/client | Change |
|---|---|
| modules/core/index.js | Register the feature flag. |
| modules/core/numbering.js | Read the preview and cancel stale requests. |
| modules/core/numberingLabels.js | Supply English and Telugu text. |
| platform/workdesk/CodeCard.jsx | Display the server value, selector, refresh and retry controls. |
| platform/workdesk/codeCard.css | Use theme tokens, wrapping and 44 px controls. |
| platform/workdesk/index.js | Export CodeCard for later creation forms. |
| platform/shell/AppShell.jsx | Mount the card on My work for eligible accounts using the series returned in their session. |

## Verification

The ten tests in `tests/foundation-numbering.test.js` cover concurrent connections, preview and rollback, retry keys, project and financial-year boundaries, code patterns, prefix locks, HTTP permissions, company isolation, exhaustion, project masks, per-document creator roles and repeatable upgrades of existing series. A separate SQLite stress run used eight worker connections. Of 240 saves, 40 deliberately rolled back. The 200 committed codes ran from CEM-00020 to CEM-00219 without duplicates or gaps. Verification of the audit chain passed.

The browser test in `e2e/numbering.spec.js` checks item and machine previews, refresh, series changes, an ineligible account, 44 px controls and overflow at normal and XL text sizes.

A separate built-app check used a Telugu demo session at all four viewport widths. The code card rendered the Telugu labels, recovered from a simulated offline refresh and displayed the same server preview after reconnection.

| Check | Result |
|---|---|
| npm run migrate | Applied the numbering migration. Repeat run had nothing to apply. |
| npm run erp:migration-check | 48 passed, including fresh migration, down and reapply, demo repeatability and the numbering tests. |
| npm run erp:db-lint | 36 tables checked. |
| npm run lint | Passed. |
| npm run typecheck | Passed. |
| npm run build | Passed with dependency directive warnings. |
| npm test | 63 unit tests and 93 browser tests passed. |
| npm run erp:permission-audit | 39 series, 30 roles and 49 permissions checked across the application. |
| git diff --check | Passed. |
| npm run erp:route-check | 39 passed. |

The foundation tests are included in the unit count. The route suite reruns a subset of browser tests. The source patch in the review archive was verified against local commit `49b006f`.

## Screenshots

| Preview | 360 × 740 | 390 × 844 | 768 × 1024 | 1280 × 800 |
|---|---|---|---|---|
| Item | [360](fresh-ui/007/item-360.png) | [390](fresh-ui/007/item-390.png) | [768](fresh-ui/007/item-768.png) | [1280](fresh-ui/007/item-1280.png) |
| Machine | [360](fresh-ui/007/machine-360.png) | [390](fresh-ui/007/machine-390.png) | [768](fresh-ui/007/machine-768.png) | [1280](fresh-ui/007/machine-1280.png) |
| Item in Telugu | [360](fresh-ui/007/telugu-360.png) | [390](fresh-ui/007/telugu-390.png) | [768](fresh-ui/007/telugu-768.png) | [1280](fresh-ui/007/telugu-1280.png) |

Visual approval: approved by the owner
