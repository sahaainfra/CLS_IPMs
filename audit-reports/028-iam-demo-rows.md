# 028 · Users and access for CLS Infra

## Back end

| Object | Change |
|---|---|
| `20261219100000_iam_access.up.sql` | Adds the two project registers, scoped uniqueness, foreign keys, indexes and the IAM_ACCESS approval definition. |
| `20261219100000_iam_access.down.sql` | Removes only the new registers and an unreferenced definition. Back up the registers before rollback. |
| `iam_project_accounts` | Stores a project account code, optional IAM identity, observation date, last sign-in date and two-step status with standard audit columns. |
| `iam_access_requests` | Stores the fixed code, issued number, project, kind, title, reference, due date, owner, optional subject, limit in integer paise and duration in days. |
| `wf_definitions` | Registers Manager followed by Admin. Five submitted requests use the existing workflow instance, task, history, audit and outbox services. The surveyor request remains at Requested before submission. |
| `GET /api/v1/iam/access?projectId=LVR-A` | Returns scoped work and account metrics under data. NH44-B uses the same route. No public seed or write endpoint was added. |

The service checks the existing `ff.iam.p0203` gate and `iam.user.view` for reads. The new `iam.access.create` permission belongs to SYSADM. Each request uses a fixed key and the company IAM number series. The manager can review only the assigned project. The workflow controls the current step. The register uses the security review date of 18 December 2026 for overdue and inactivity calculations.

## Server verification

- Fresh SQLite database passed 25 migrations, integrity, foreign key, checksum and audit-chain verification. The first demo seed wrote 1,511 rows including audit. The second wrote zero.
- A copy of the Prompt 027 database applied just the new migration. The first seed wrote 414 rows including audit and the second wrote zero. The existing audit chain verified. Legacy snapshots are ignored and left intact on upgrade.
- All 59 migration checks passed, including down and up. Database lint checked 64 tables. Permission audit covered 14 IAM routes, 30 roles, 63 permissions and 40 seeded number series.
- All five two-project tests passed. The real API returned both sets of counts. Tests covered anonymous access, revoked roles, project isolation, malformed and unknown projects, the disabled flag, number uniqueness and audit entries. Changing one account in the test database changed both calculated metrics. A manager returned a request with a remark, the maker resubmitted it and both approvals survived another seed.
- The full-stack HTTP smoke walk, lint, type checking, production build and bundle budget passed.
- The final npm test run passed 100 unit and integration tests and 159 browser tests. The separate route check passed all 75 tests.

## Rows inserted

| Number | Project | Work and reference | State and step | Due in December 2026 | Owner |
|---|---|---|---|---|---|
| IAM-0001 | LVR-A | Site engineer access, Tower C · New joiner | Manager check · Manager | 19 | Ramesh P |
| IAM-0002 | LVR-A | Remove old store keeper · Left on 30 Nov | Done · Done | 01 | Admin CLS |
| IAM-0003 | LVR-A | Client viewer sign-in · Lakeview client | Admin check · Admin | 20 | Admin CLS |
| IAM-0004 | NH44-B | Surveyor access · Temporary for 30 days | Requested · Requested | 21 | Venkat S |
| IAM-0005 | NH44-B | 3 accounts unused for 60 days · Review needed | Overdue · Admin | 10 | Admin CLS |
| IAM-0006 | NH44-B | Finance role for Naveen K · Bills up to ₹10 lakh | Done · Done | 12 | Admin CLS |

| Project | Accounts | Access requests | Unused at least 60 days | Two-step on |
|---|---:|---:|---:|---:|
| Lakeview Residency | 52 | 2 | 4 | 49 of 52 (94%) |
| NH-44 Bridge Package | 34 | 3 | 3 | 30 of 34 (88%) |
| Combined project observations | 86 | 5 | 7 | 79 of 86 (92%) |

**Rows skipped — zero.** To reconcile five requests with six work items, the count includes grants and reviews and excludes the completed removal. The 86 observations include 49 links to project-eligible identities and 37 account codes without credentials. A person assigned to both projects can have two observations. All 29 original sign-ins and designations remain intact. The finance example stores 100,000,000 paise and references Naveen K. The examples grant no additional login or financial rights.

## Files and scope

- `src/server/modules/iam/access.js` handles provisioning, workflow visibility and scoped queries.
- `src/server/modules/iam/routes.js` registers the project read route.
- `src/server/modules/iam/service.js` dispatches the authenticated read.
- `src/server/modules/registry.js` lists both new tables.
- `src/server/app.js` connects the IAM workflow resolver.
- `src/server/platform/workflow/chains.js` declares the review sequence.
- `seeds/demo/iam.js` describes the account observations and access examples.
- `seeds/demo/two-projects.js` registers seedIamRows with the existing transaction and demo guard.
- `seeds/demo/catalog.js` corrects the Lakeview manager to Ramesh P.
- `seeds/demo/index.js` stops writing generic IAM copies.
- `seeds/demo/numbering.js` adds the IAM series.
- `tests/demo-two-projects.test.js` verifies every record, metrics, scoped HTTP responses and approval replay.
- `tests/foundation-auth.test.js` exercises the new protected GET route.
- `tests/foundation-home.test.js` checks the new manager approval in Needs you.
- `tests/foundation-start.test.js` verifies updated migration, snapshot and audit totals.
- `docs/erp/PERMISSION_BASELINE.json` registers the create permission.
- `docs/erp/DB_CHANGES.md` records migration and rollback.
- `docs/erp/IAM.md` documents the register contract.
- `docs/erp/CLS_FULLSTACK_STATUS.md` updates the module and schema inventory.

This prompt covers demo provisioning. The existing dashboard still uses preview figures. Prompt 029 owns the dashboard API and screen integration. No screen layout changed.

Visual approval: pending with the owner
