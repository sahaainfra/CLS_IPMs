# 073 · Machinery demo register

## Server

| Addition | Behavior |
|---|---|
| migrations/20261221040000_plant_register.up.sql | Creates two tables, four lookup indexes and the scoped Machinery feature flag. |
| migrations/20261221040000_plant_register.down.sql | Reverses the register migration. Preserve issued numbers, operational records and approval history before rollback. |
| plant_machines | Stores the company asset code, project, unique site tag, equipment name, hire status, site presence and working status. A working machine must be on site. |
| plant_records | Stores the project and machine, issued number, kind, due date, optional owner and step, fault, meter, diesel rate and limit in thousandths, and integer rental days. A composite foreign key prevents cross-project links. |
| GET /api/v1/plant/register | Returns visible project groups, counts and assigned records inside the data envelope. Accepts projectId=all, LVR-A or NH44-B. Responses are private and uncached. |

Both tables carry a stable primary key, company, creation and update metadata, soft deletion and version. The register uses `plant.register.view` for PMSUP, PLANTMGR, PLAN, PM, PD and DIR within the user's project scope. Provisioning uses existing `plant.machine.create` and `plant.log.create` permissions. The `ff.plant.register` flag is enabled in development, test and the CLS demo company, and off by default.

The service in `src/server/modules/plant/` validates owners and readings, issues codes and submits each assigned job to the existing project approval protocol. Machine codes use the company EQ series. Site tags remain independent. Logs, fuel and maintenance use LOG, FUEL and MNT. The import runs in one transaction with audited writes. Stable identifiers prevent repeat seeding from overwriting decisions or consuming additional numbers.

The six PLANT_RECORD submissions use the existing non-financial review chain from project manager to project director. Reported, Checked and Certified describe the supplied operational steps. The shift retains the requested “waiting for foreman” state. The demo has no separate foreman approver. The rent draft records 26 days. No rental price was provided, so it creates no payment or accounting entry. No new event type was needed.

## Verification

- A clean migration applied 66 scripts. All 59 foundation checks passed, including rollback, replay and feature flags. Database checks verified the schema, checksums, referential integrity and the company audit chain. Database lint checked 154 tables. The permission audit counted 454 method and path pairs, 32 roles and 109 permissions.
- All nine tests in `tests/demo-two-projects.test.js` passed. They verify the six jobs, measured values, per-project counts, designated owners, approval history, unique numbers, disabled flags, safe environments and replay. A return with a remark survives a second seed. The Home test confirms that the Lakeview manager sees three Machinery reviews alongside eight prior items.
- Signed-in HTTP requests returned only the assigned project for Ganesh P, Srinu M and Prasad N. Kiran J and cross-project requests received 403. Invalid or repeated project parameters received 422. With the feature disabled, the service returns 404.
- The complete demo wrote 53,699 rows including audit records on the first run and zero on the second. The isolated Machinery seed also wrote zero on replay. Lint, type checking, production build, bundle limits and the full API walkthrough passed.
- An upgrade on a copy of the 071 database applied only the Machinery migration. The seed wrote 654 rows including audit entries, then zero. All 6,420 prior items, 28 changes, 20 catalogue records, 101 number issues, 181 workflow instances and 359 workflow tasks matched the original rows exactly.
- The combined 072–073 regression suite passed all 472 tests. The npm test run covered 187 unit and server tests plus 111 browser cases with route titles excluded. The separate erp:route-check run covered all 174 route cases. Playwright used the repository device profiles with a 150-second test timeout and 15-second assertion timeout.

## Demo rows

`seeds/demo/two-projects.js` includes `seedPlantRows` from `seeds/demo/plant.js` in moduleRows. The demo requires ERP_DEMO_SEED=true in development or test. It uses existing CLS Infra accounts and designations.

**Six requested jobs inserted, zero skipped.** Dates refer to the December 2026 demo period.

| Project | Machine | Reference | State | Due | Owner | Step |
|---|---|---|---|---|---|---|
| Lakeview Residency | Concrete pump CP-1 | Hydraulic leak | Under repair | 17 Dec | Ganesh P | Checked |
| Lakeview Residency | Tower crane TC-2 | Shift log, meter 4,612 h | Waiting for foreman | 18 Dec | Ganesh P | Checked |
| Lakeview Residency | Hoist H-3 | Insurance ends 24 Dec | Renew insurance | 24 Dec | Ganesh P | Reported |
| NH-44 Bridge | Excavator EX-4 | Diesel 14.2 L/h, limit 12 | Over limit | 17 Dec | Srinu M | Checked |
| NH-44 Bridge | Tipper TP-08 | Fitness ends 20 Dec | Renew fitness | 20 Dec | Srinu M | Reported |
| NH-44 Bridge | Piling rig PR-2 (hired) | December rent from 26 days | Rent draft ready | 31 Dec | Prasad N | Certified |

### Counts from the server

| Project | On site | Working today | Documents due | Diesel over limit |
|---|---:|---:|---:|---:|
| LVR-A | 21 | 19 | 2 | 1 |
| NH44-B | 17 | 14 | 3 | 3 |
| Total | 38 | 33 | 5 | 4 |

The snapshot contains 38 machine rows and 12 operational records. To reproduce the requested totals, the seed adds 32 generic machines and six illustrative observations beyond the named jobs. Three observations are expiries and three are fuel readings. They count toward the totals without adding work assignments. The server counts current fleet status, document records and distinct machines with readings above their limits.

Prompt 073 adds no screen. The Machinery home endpoint and dashboard are specified for prompt 074.

Visual approval: pending with the owner
