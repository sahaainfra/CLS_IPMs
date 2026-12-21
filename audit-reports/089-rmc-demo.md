# 089 · Batching Plant demo

## Server

- `20261221102000_rmc_register` adds three project-scoped tables, source reference and number constraints, indexes, and the register flag. The down script removes those tables and default flag rows.
- `rmc_pours` stores volume in thousandths of a cubic metre, grade, pour time and truck progress. RMC_POUR goes through the Project Manager and Project Director. Its review task appears in Needs you.
- `rmc_batches` stores grade, volume and signed cement variance and limit in thousandths of a percentage point.
- `rmc_tickets` stores mixer, load, at-site minutes, site file and return time.
- `GET /api/v1/rmc/register?projectId=LVR-A&day=2026-12-18` returns pours, batches, tickets, owner names and project totals. The day selects production and dispatch activity. Requests span due dates. Demo reads default to the latest production day.
- `ff.rmc.register` is enabled for development, test and the demo company. The read permission is rmc.register.view. The import uses rmc.batch.create. The dashboard and its home route belong to 090.

The two-project server test checks all six examples, exact totals, wrong-project access, malformed dates and repeat seeding. Ravi T and Kiran B were absent. Both were provisioned as Batching Plant In-charges for their respective project using IAM. Existing designations are unchanged. Both received HTTP 403 for the other project.

## Rows inserted

7 pour requests, 60 production batches and 7 dispatch tickets. All 74 business rows use the existing number series and audit service. The six named examples are included in those totals. External ticket and batch references remain separate from issued numbers. Two requests were approved and five await review. No rows skipped. The second seed wrote zero rows.

| Project | Example | State on the demo register | Owner |
| --- | --- | --- | --- |
| Lakeview | Slab 11, Tower B · 186 m³ M30 | Approved, ready for 06:00 on 19 Dec | Ramesh P |
| Lakeview | TM-3 · DT-0412 · 7 m³ M30 | Dispatched on 18 Dec | Ravi T |
| Lakeview | Columns, level 12 · 24 m³ M40 | Waiting for PM, due 20 Dec | Ramesh P |
| NH-44 | Pile cap P7 · 142 m³ M35 | Pouring, 18 of 26 trucks on 18 Dec | Prasad N |
| NH-44 | B-2291 | Batched on 18 Dec, +3.4% against 2% | Kiran B |
| NH-44 | DT-0398 | At site for 52 minutes on 18 Dec, site photo pending | Srinu M |

| 18 December 2026 | Concrete | Requests waiting | Mixers out | Batches over limit |
| --- | ---: | ---: | ---: | ---: |
| Lakeview Residency | 186 m³ | 2 | 3 | 1 |
| NH-44 Bridge Package | 226 m³ | 3 | 4 | 2 |

- A fresh database applied 75 migrations. Two demo seeds wrote 57,333 and then zero changes including audit entries. Database integrity, foreign keys, migration checksums and the company audit chain passed. Database lint checked 182 tables. This repository has no erp:schema-diff command.
- Permission audit verified 497 registered method and path pairs, 34 roles and 115 permissions. Migration checks passed 59 of 59. The full API smoke walk passed.
- Token generation, lint, type checking, production build and bundle budget passed. The clean npm test rerun passed all 235 unit and integration tests. The project manager's Needs You expectation now counts two pending Lakeview pours.
- Playwright used isolated copies of the real seeded databases and a built client for the personal fixtures. The route checks also used the normal Vite servers. All 24 focused Machinery and icon checks passed, covering 360, 390, 768 and 1280 px, enlarged text, document width, touch targets and browser errors.
- The wider Playwright run covered 309 cases in two groups. Of 111 non-route tests, 109 passed initially. Two mobile shell tests started before the separate demo shell page had been built. Both passed after building it and on the final npm test rerun. Of 198 route tests, 197 passed initially. The tablet photo remained queued beyond the 15-second assertion. That test passed twice unchanged, with the same server and a fresh database. The cause of the delay remains unconfirmed.
- All seven phone groups passed again with screenshot capture enabled. The review includes 78 views at each of 360, 390 and 1280 px and one tablet Home capture.

Visual approval: pending with the owner
