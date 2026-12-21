# 074 · Machinery dashboard

## Server and data

| Addition or change | Behavior |
|---|---|
| migrations/20261221050000_plant_home.up.sql | Adds the reporting tables, indexes and feature flag. Reuses the existing menu entry for /plant/home. |
| migrations/20261221050000_plant_home.down.sql | Removes the dashboard schema and restores the prior menu entry. Archive the reporting tables before reversal. |
| plant_weekly_use | One row per company, project, week ending and category, with integer running and available minutes. |
| plant_checks | Stores RC, PUC, permit and load test dates, plus running and idle rates and limits in thousandths of a litre per hour. Each check references a machine in the same project. |
| plant_reconciliations | Stores monthly diesel issued and dip consumption in thousandths of a litre, billed days, internal days and allocated days. |
| ui_navigation_entries | One visible entry named Machinery and three non-menu destinations for lists and records. Old /plant links resolve to /plant/home. |
| ui_work_items | Six assigned jobs link to their records and finish on a terminal workflow decision. |
| core_feature_flags | Adds ff.plant.p1701, enabled for development, test and the demo company. Both this flag and ff.plant.register gate dashboard access. |
| GET /api/v1/plant/home | Uses buildHome to return permitted projects, as-of time, scoped metrics, chips, work, steps, approvals, chart and the shared dashboard sections. |
| GET /api/v1/plant/list | Accepts projectId and filter. Returns the same matching rows and totals used for each tile, plus the repairs list. |
| GET /api/v1/plant/record | Accepts projectId and id. Returns the selected asset or observation, with its associated readings or workflow details. |
| GET /api/v1/plant/register | Reuses the dashboard calculation for expiry and fuel windows. Keeps the existing six assigned jobs separate from supporting observations. |
| GET /api/v1/ui/navigation | Exposes one Machinery menu entry when both flags and the existing view permission permit access. |
| GET /api/v1/ui/launchpad | Reports six open and three late across both projects for a reader with access to both. |
| GET /api/v1/ui/home/needs-you | Includes each owner's assigned work and existing workflow reviews. |
| POST /api/v1/core/report-signoffs | The shared project sign-off chain supports plant-dashboard exports. Downloads use the existing ledger. |
| GET /api/v1/core/mis-close | Shows Plant and Machinery checks per project. |
| POST /api/v1/core/mis-close/items/:id/finalise | Refuses submission while required plant reconciliations are incomplete. |

All three new tables include company and project scope, creation and update metadata, version and soft deletion. There are no new permission keys. The existing plant.register.view right covers the register, dashboard, lists and records. Plant Managers now have core.misclose.view. Machinery readers without board access only see their own project’s Machinery summary. The app checks rights and feature flags on the server.

### Verified results

| Figure | Both projects | Lakeview Residency | NH-44 Bridge Package |
|---|---:|---:|---:|
| Machines on site | 38 | 21 | 17 |
| Working today | 33 | 19 | 14 |
| Documents due | 5 | 2 | 3 |
| Diesel over limit | 4 | 1 | 3 |
| Open jobs | 6 | 3 | 3 |
| Late jobs | 3 | 1 | 2 |
| Crane use | By project | 82% | 74% |
| Pump use | By project | 64% | 71% |
| Earth mover use | By project | 58% | 66% |

The demo shows the fleet snapshot dated 21 December 2026. The six utilisation records use illustrative minute totals to reproduce the supplied percentages. The server calculates running minutes divided by available minutes. Live date windows use the current day in India. Expiry includes overdue documents and the next 30 days. Diesel counts a machine once if any running or idle rate exceeds its limit during the seven calendar days ending on the reporting day. The work chips show All 6, Late 3, Waiting 2 and Done 0. The rent draft is in progress and appears under All.

The shared dashboard provides alerts, prior-month comparison when the same reader has a sample for the same projects, calculation explanations, ageing, changes, a stale-data warning, and Excel and PDF snapshots. The existing budget notice remains until Step 12 supplies the ledger.

### Month close

The three per-project checks cover log sheets and meters, diesel against dip, and hire bills and internal hire. A missing reconciliation blocks Final. The shared calendar supplies the department due date. The summary shows final items against total, a late indicator or days remaining, and expandable lines grouped by project. The existing mis.close.intimation event alerts the superior once after the deadline. Tests verify the stored notification and queue. External mail and chat delivery were outside this check.

The designated owner is PLANTMGR. The demo has no person assigned that role, so the demo alone uses the existing project manager and reporting line. The dashboard does not invent paid bills, approved shifts, reconciled diesel or accounting entries. Batching plant material and cost per cubic metre belong to prompt 090.

## Implementation files

| File | Change |
|---|---|
| src/shared/plant.js | Shared permissions, flag, metrics, step order and link builders. |
| src/server/modules/plant/index.js | Registers close checks and tables. |
| src/server/modules/plant/routes.js | Mounts private, uncached reads. |
| src/server/modules/plant/service.js | Resolves project access, supporting observations, inclusive windows and work completion. |
| src/server/modules/plant/provision.js | Validates and publishes use data and assigned work with stable identifiers. |
| src/server/modules/plant/home.js | Builds the dashboard, scoped lists and detail responses. |
| src/server/modules/plant/close.js | Registers the three month-end checks. |
| seeds/demo/plant.js | Adds illustrative weekly utilisation and links the six existing jobs to personal work. |
| src/server/modules/core/flags.js | Registers the dashboard feature switch. |
| src/server/modules/core/reports.js | Authorises the Machinery snapshot. |
| src/server/modules/ui/navigation.js | Applies the register gate and Telugu navigation names. |
| src/server/modules/ui/routes.js | Supplies launchpad totals. |
| src/server/modules/ui/home.js | Filters assigned work when dashboard access is disabled. |
| src/server/modules/updates/close.js | Supports enabled checks, demo owner fallback and required reconciliation. |
| src/server/modules/updates/dashboard.js | Restricts the Machinery close summary to its own department and visible projects. |
| src/client/modules/plant/index.js | Registers the lazy home, list and record views. |
| src/client/modules/plant/home/homeConfig.js | Defines tile order, tones, destinations and Indian number and date formatting. |
| src/client/modules/plant/home/PlantHomePage.jsx | Renders ScopedHome and links to the fleet and maintenance pages. |
| src/client/modules/plant/Register.jsx | Displays filtered lists, asset details, observations and steps. |
| src/client/modules/plant/labels.js | Adds Telugu labels for Machinery. |
| src/client/modules/plant/plant.css | Keeps phone tiles and chips compact, with inline details and accessible touch targets. |
| src/client/modules/updates/Dashboard.jsx | Shows the reporting date and expandable project close lines. |
| src/client/modules/updates/Review.jsx | Displays Machinery details inside the shared approval review. |
| src/client/modules/updates/labels.js | Adds the fleet date label. |
| src/client/platform/shell/AppShell.jsx | Routes new and legacy links and retains the existing phone bar. |
| src/client/platform/workdesk/ModuleHome.jsx | Supports a 100% chart scale and missing values. |
| src/client/platform/workdesk/WorkList.jsx | Labels the Machinery work list. |
| scripts/permission-audit.mjs | Checks the three new GET routes. |
| tests/foundation-start.test.js | Updates migration, flag and audit assertions. |
| tests/plant-home.test.js | Exercises real reads, filtering, roles, dates, decisions, comparisons, month close and escalation. |
| e2e/plant-home.spec.js | Verifies interactions, downloads, denied access and four viewport sizes. |
| docs/erp/DB_CHANGES.md | Records the migration and rollback precautions. |
| docs/erp/FLAGS.md | Documents dashboard settings. |
| docs/erp/PERMISSION_BASELINE.json | Adds Plant Manager to the existing close-board right. |
| docs/erp/NAMES_MAP.md | Lists module routes, permissions, flags and close codes. |
| docs/erp/CLS_FULLSTACK_STATUS.md | Updates the registry and schema totals. |

## Checks

- Fresh database migration and replay passed. The first seed wrote 53,738 rows including audit entries. The second wrote zero. All 59 foundation tests passed.
- Database lint checked 157 tables. Integrity, foreign keys, schema, 67 migration checksums and the company audit chain passed. The permission audit checked 457 method and path pairs, 32 roles and 109 permissions.
- On a copy of the 073 database only the new migration ran. The first seed wrote 39 rows and the second wrote zero. All 38 machines, 12 records, 151 issued numbers, 187 workflow instances, 365 workflow tasks and 66 prior personal work items matched exactly.
- All six Machinery server tests passed. Denied roles and cross-project requests returned 403. Invalid parameters returned 422. Unavailable records returned 404. Final approval completed the assigned task and supplied the approved meter to the close check.
- Lint, type checking, the production build and bundle limits passed. Across the combined suite, 481 distinct tests passed after one route correction. The npm test run covered 193 unit and server cases and 111 browser cases with route titles excluded. The separate erp:route-check run covered 177 route cases. Playwright used the repository device profiles with longer test and assertion timeouts.
- The initial route run passed 176 tests and found one mobile regression. I limited the old /plant redirect to signed-in accounts. The standalone shell now preserves its original module. The affected test passed on all three profiles and passed again on a fresh mobile server. Signed-in coverage includes the legacy link.
- All three dedicated Machinery browser cases passed. At 360, 390, 768 and 1280 px the views passed overflow, 44 px touch target, XL clipping and console checks. The tests cover project switching, chips, in-place detail, drill-down, denied access and downloads. The export check confirms Excel and PDF files download through the shared sign-off workflow. It does not certify an approval signature on the generated files.

## Scope and visual reference

The Step 07 design ZIP and its two 17-plant reference images were absent from the workspace and supplied archives. The review uses the written layout and shared workdesk kit. A direct image comparison remains unavailable. The repository had no Daily Equipment Log, prior Plant or Maintenance dashboard, photo target, record advance or reminder action. The two dashboard addresses now open read-only fleet and maintenance views. The home includes Open and omits unsupported actions. Existing shared approval screens handle review decisions.

## Screenshots

| View | Small phone | Phone | Tablet | Desktop |
|---|---|---|---|---|
| Home | [360 px](fresh-ui/074/home-360.png) | [390 px](fresh-ui/074/home-390.png) | [768 px](fresh-ui/074/home-768.png) | [1280 px](fresh-ui/074/home-1280.png) |
| Selected job | [360 px](fresh-ui/074/detail-360.png) | [390 px](fresh-ui/074/detail-390.png) | [768 px](fresh-ui/074/detail-768.png) | [1280 px](fresh-ui/074/detail-1280.png) |
| Weekly use | [360 px](fresh-ui/074/chart-360.png) | [390 px](fresh-ui/074/chart-390.png) | [768 px](fresh-ui/074/chart-768.png) | [1280 px](fresh-ui/074/chart-1280.png) |
| Close checks | [360 px](fresh-ui/074/close-360.png) | [390 px](fresh-ui/074/close-390.png) | [768 px](fresh-ui/074/close-768.png) | [1280 px](fresh-ui/074/close-1280.png) |
| Working machines | [360 px](fresh-ui/074/fleet-360.png) | [390 px](fresh-ui/074/fleet-390.png) | [768 px](fresh-ui/074/fleet-768.png) | [1280 px](fresh-ui/074/fleet-1280.png) |
| Documents due | [360 px](fresh-ui/074/maintenance-360.png) | [390 px](fresh-ui/074/maintenance-390.png) | [768 px](fresh-ui/074/maintenance-768.png) | [1280 px](fresh-ui/074/maintenance-1280.png) |
| Record | [360 px](fresh-ui/074/record-360.png) | [390 px](fresh-ui/074/record-390.png) | [768 px](fresh-ui/074/record-768.png) | [1280 px](fresh-ui/074/record-1280.png) |

Visual approval: pending with the owner
