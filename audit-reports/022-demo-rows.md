# 022 · Company setup demo rows

## Back end

Migration `20261219050000_core_setup.up.sql` adds five tables, the series approval definition and environment defaults. Its paired `20261219050000_core_setup.down.sql` removes the new tables in dependency order and removes migration-owned defaults. It preserves an approval definition referenced by existing workflow history or activations.

All five tables carry company and project keys, identity, creation and update timestamps and actors, soft deletion and version. Each new row has an audit entry.

| Table | Added fields and relationships | Rows |
| --- | --- | ---: |
| `core_financial_years` | Year code, start, end and open or closed state per project | 2 |
| `core_setup_records` | Code, kind, title, reference, due date, IAM owner, calendar year and step, working days and shift | 6 |
| `core_project_series` | Project prefix, year, company series and optional setup record | 42 |
| `core_holidays` | Calendar, holiday date and name | 22 |
| `core_gst_items` | Setup record, item code and nullable place of supply | 3 |

- `GET /api/v1/core/setup?projectId=LVR-A` returns the project records, financial year, series, holidays and open checks in the data envelope. The same route accepts NH44-B.
- `core.setup.view` allows the Director, System Administrator, IT Administrator and Master Data Steward within their assignments. The service checks both company and project.
- `core.setup.create` allows the IT Administrator to provision records inside a transaction. Provisioning runs internally through the opt-in seed. There is no public seed endpoint.
- `ff.core.setup` is enabled for development, test and the CLS demo company. Staging and production remain disabled.
- The existing numbering service validates each series definition. Project assignments reuse the company series without issuing a bill or receipt or resetting counters.
- The workflow service recorded three `workflow.CORE_SERIES.submit` events and two `workflow.CORE_SERIES.approve` events. Admin CLS submitted the series. Sridhar V approved both bill series. The receipt series awaits his decision.
- The existing workflow routes use the setup permission and project scope when resolving a series. The setup service reads current approval status and counts missing GST values. A record at the Checked step counts as one open check. A draft holiday list is excluded.

## Server verification

| Check | Result |
| --- | --- |
| Fresh database | 20 migrations applied. First demo seed wrote 1,100 changes including audit and workflow. Second run wrote zero. |
| Upgrade from Prompt 021 on a disposable copy | One migration applied. First seed wrote 263 changes and the second wrote zero. Existing legacy snapshots remained untouched. |
| Database checks | Integrity, foreign keys, migration checksums, clean schema comparison and company audit chain passed. Database lint checked 55 tables. |
| Permission audit | 30 roles, 55 permissions and 83 registered method and path pairs verified. |
| Setup API | Sridhar V received 200 for both projects and the pending workflow instance. Invalid project syntax returned 422. Kiran J received 403. The service denied a Lakeview-only role access to NH-44. |
| Approval test on a separate database | Returned with a remark, resubmitted in cycle 2 and approved. The remark persisted and Lakeview open checks fell to zero. Reseeding preserved the decision. |
| Automated tests | 59 migration checks, 93 unit and integration tests, 147 browser tests and a separate rerun of 72 route checks passed. Lint, type checking, build, bundle budget and full-stack smoke passed. |

## Demo records

`seedCoreRows` runs from `moduleRows` in `seeds/demo/two-projects.js` after project creation. It uses the existing six catalog entries and the additional details in `seeds/demo/core.js`. Fresh seeds no longer write duplicate CORE snapshots. The seed requires ERP_DEMO_SEED=true in development or test.

| Code | Project | Item | Reference | State | Due | Owner | Step |
| --- | --- | --- | --- | --- | --- | --- | --- |
| CORE-1 | LVR-A | Holiday list 2027 | Lakeview calendar | Draft | 24 Dec 2026 | Admin CLS | Draft |
| CORE-2 | LVR-A | Bill number series | RA/LKV/2026-27 | Live | 01 Apr 2026 | Admin CLS | Live |
| CORE-3 | LVR-A | Material receipt number series | GRN/LKV/2026-27 | Needs approval | 22 Dec 2026 | Sridhar V | Checked |
| CORE-4 | NH44-B | Night shift calendar | NH-44 · 7-day week | Checked | 20 Dec 2026 | Admin CLS | Checked |
| CORE-5 | NH44-B | GST place of supply | Andhra Pradesh | Missing on 3 items | 15 Dec 2026 | Padma L | Checked |
| CORE-6 | NH44-B | Bill number series | RA/NH44/2026-27 | Live | 01 Apr 2026 | Admin CLS | Live |

All six rows were inserted. Zero rows were skipped.

| Project | Number series | FY 2026–27 | Holidays in 2027 | Open checks |
| --- | ---: | --- | ---: | ---: |
| Lakeview Residency | 24 | Open | 12 | 1 |
| NH-44 Bridge Package | 18 | Open | 10 | 2 |

The brief supplies day and month. Due dates use 2026, consistent with the April 2026 start of the financial year. Admin maps to the existing Admin CLS identity. Individual holiday dates, the additional series selections and the three GST item codes are illustrative demo choices.

Prompt 022 changes data and server behavior only. The approved screens remain unchanged. Prompt 023 covers the company dashboard and its home endpoint.

Visual approval: pending with the owner
