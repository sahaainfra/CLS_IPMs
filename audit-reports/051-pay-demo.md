# CLS Infra ERP · 051 · Payroll example records

## Database and API

- `20261220040000_pay_register.up.sql` adds payroll storage, unique keys, indexes and ff.pay.p0801 for development and test.
- `pay_periods` stores gross payroll, attendance gap and missing account counts, statutory dues and the payment deadline by company, project and month.
- `pay_items` stores the fixed code, PAY number, work kind, title, reference, headcount, hours in thousandths, amount in integer paise, state, due date, owner and step.
- `GET /api/v1/pay/register?projectId=all&month=2026-12` returns scoped periods and work rows with the existing IAM names and designations. Only the caller’s permitted projects are included. Invalid filters return 422 and unauthorized access returns 403.
- `20261220040000_pay_register.down.sql` removes the two tables and migration defaults. Shared approval and number history remain.

The demo uses the existing pay.payroll.create right and the PAY series. The new pay.payroll.view permission covers payroll, HR managers, project managers, project directors and directors within their assignments. Company flag seeding enables payroll for CLS. The import runs through the service inside the demo transaction. The HTTP register is read-only.

## Verification

The clean migration applied 44 migrations. Schema and audit verification passed for 96 tables. Permission audit covered 30 roles and 76 permissions. The demo wrote 7,777 rows including audit and zero on replay. All 59 foundation checks passed. Lint, typecheck, build, bundle limits and the authenticated smoke walk passed. The final suite passed 134 unit and integration tests and 228 browser tests.

The two-project tests verify all six owners and states, typed values, unique numbers, IAM designations, project isolation, denied reads, invalid filters, approval history, a returned overtime request and a replay that preserves the correction. Foundation tests confirm the extra pending item and audit records.

## Inserted records

| Project | Work | Reference | State | Due | Owner | Step |
|---|---|---|---|---|---|---|
| Lakeview | Wages, 1 to 15 Dec | 322 workers · ₹38.6 L | checking | 20 Dec | Swathi G | Check |
| Lakeview | December staff salary | 34 staff | attendance | 31 Dec | Swathi G | Attendance |
| Lakeview | Slab 11 overtime | 46 workers · 212 hours | needs approval | 19 Dec | Ramesh P | Approve |
| NH-44 | Wages, 1 to 15 Dec | 176 workers · ₹19.9 L | paid | 16 Dec | Swathi G | Paid |
| NH-44 | No bank account | 6 workers · cash against receipt | fix needed | 18 Dec | Venkat S | Check |
| NH-44 | December PF and ESI | ₹6.4 L | calculate | 15 Jan | Swathi G | Calculate |

| December 2026 | Payroll | Attendance gaps | Missing accounts | PF and ESI due 15 Jan 2027 |
|---|---|---|---|---|
| Lakeview | ₹1.05 Cr | 9 | 3 | ₹11.8 L |
| NH-44 | ₹0.57 Cr | 8 | 6 | ₹6.4 L |
| Both | ₹1.62 Cr | 17 | 9 | ₹18.2 L |

No rows skipped. The brief gives aggregate counts, so no individual bank records or attendance gaps were invented. The headcounts follow the supplied wage references. The historical NH-44 payment is a demo status after HR Manager and Director approval. No funds were transferred. Lakeview overtime awaits the project manager under the non-monetary project protocol because the brief gives hours only.

## Files

- `src/server/modules/pay/index.js` provides the register, authorization and workflow record visibility.
- `src/server/modules/pay/provision.js` validates the import, assigns numbers, submits approvals and records audit entries.
- `seeds/demo/pay.js` defines the December figures for both projects.
- `seeds/demo/two-projects.js` registers seedPayRows with the existing module loaders.
- Server app, registry, flags, permission baseline and permission audit register the module.
- Demo, foundation home and startup tests cover replay, workflow and database counts.

This prompt adds demo data and a read API. The payroll dashboard and its home endpoint belong to Prompt 052.

Visual approval: not needed for this prompt (no screens)
