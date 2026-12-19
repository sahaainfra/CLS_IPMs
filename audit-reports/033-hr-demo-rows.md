# 033 · Staff and HR demo records for CLS Infra

## Back end

| Object | Change |
|---|---|
| `20261219140000_hr_workforce.up.sql` | Adds the three project registers, scoped foreign keys, indexes, uniqueness constraints and approval definition. |
| `20261219140000_hr_workforce.down.sql` | Removes the registers in dependency order and removes the approval definition only if unused. Export the registers before rollback. |
| `hr_people` | Stores person code, name, staff or worker category, designation or trade, ID proof status and gang. Designation codes reference the company directory. |
| `hr_attendance` | Stores one present or absent mark per person, project and day. |
| `hr_work` | Stores code, issued number, type, title, reference, due date, owner, optional subject, leave dates, quantity in thousandths and candidate count. |
| `wf_definitions` | Adds HR_WORK with Manager and HR steps. Four submissions and three approvals use the existing workflow service. The two other requests remain unsubmitted. |
| `GET /api/v1/hr/register?projectId=LVR-A` | Returns the project, attendance date, four computed totals and work rows under data. Use NH44-B for the bridge project. |

All three tables have company and project scope, timestamps, creator, updater, soft deletion and version fields. Fixed keys prevent a second seed from issuing numbers or replaying decisions. Onboarding uses EMP, leave uses LEV and the remaining work uses the new HR series. The service audits each insert and reads live workflow steps. The demo uses Swathi G as submitter, the assigned project manager for the first review and Suresh K for HR. The listed work owner is independent of the approval actor.

The existing ff.hr.p0701 flag is enabled in development and test for CLS Infra. The combined register requires hr.employee.view, hr.worker.view and att.register.view. The provisioning service requires hr.employee.create. No new permission, flag or public write route was needed.

## Verification

- All 59 foundation checks and all six two-project tests passed. Coverage includes both real HTTP responses, malformed and unknown projects, 403 for an unauthorized user, project isolation, the disabled flag, all six records, approval send-back, attendance changes and replay.
- Fresh database verification passed all 29 migrations, integrity, foreign keys, schema, checksums and the audit chain. The first full demo seed wrote 4,913 rows including audit. The second wrote zero.
- A separate test upgraded a seeded Prompt 032 database. One migration applied, the seed wrote 3,114 rows including audit and the second run wrote zero. The audit chain verified. Upgrades retain historical generic snapshots. New databases write none for HR.
- Database lint checked 71 tables. Permission audit, lint, typecheck, build, bundle budget and the full-stack smoke walk passed.
- All 106 unit and integration tests and all 159 browser tests passed. The separate route check passed all 75 tests.

## Inserted records

| Code | Project | Work | Owner | Due in December 2026 | State | Step |
|---|---|---|---|---|---|---|
| HR-1 | LVR-A | Harish M, site engineer, Aadhaar and PAN photo reference | Swathi G | 19 | HR check | HR |
| HR-2 | LVR-A | Kiran J, leave from 24 to 26 December | Ramesh P | 19 | Needs approval | Manager |
| HR-3 | LVR-A | Induction of 18 workers, ID cards printed | Mahesh T | 16 | Done | Done |
| HR-4 | NH44-B | Four missing ID proofs, Krishna Labour gang | Venkat S | 17 | Photo needed | Request |
| HR-5 | NH44-B | Two staff need designations for allocation | Swathi G | 20 | Fix needed | Manager |
| HR-6 | NH44-B | Urgent surveyor vacancy | Swathi G | 15 | No candidates yet | Request |

No requested records were skipped. The demo stores the photo description as a reference. No identity images were supplied or created.

The register uses the latest recorded attendance day, 18 December 2026 in the demo. The seed added 498 people and 498 attendance marks.

| Project | Staff and workers | Present | Missing ID | Staff without designation |
|---|---:|---:|---:|---:|
| Lakeview Residency | 322 | 305 | 2 | 1 |
| NH-44 Bridge Package | 176 | 169 | 4 | 2 |

## Existing screen

`src/client/modules/hr/people.js` now imports the roster and proof labels from the shared demo seed. The catalog uses Ramesh P for Kiran's leave. The existing dashboard still uses the shared demo data. Prompt 034 covers the dashboard endpoint and its client integration.

Existing dashboard previews passed width and combined tile checks at [360](fresh-ui/033/hr-360.png), [390](fresh-ui/033/hr-390.png), [768](fresh-ui/033/hr-768.png) and [1280](fresh-ui/033/hr-1280.png) pixels.

Visual approval: pending with the owner
