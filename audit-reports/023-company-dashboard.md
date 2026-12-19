# 023 · Company set-up dashboard

## Back end

| Change | Purpose |
| --- | --- |
| `20261219060000_core_parameters.up.sql` | Creates a project-scoped table with a unique parameter code per company and project, indexed project reference and checked lifecycle state. |
| `20261219060000_core_parameters.down.sql` | Removes the new table on rollback. |
| `core_parameters` | Stores code, setting value and state with identity, company, project, timestamps, actors, soft deletion and version. |
| `GET /api/v1/core/home?projectId=all` | Returns authorized projects, tiles, chips, grouped counts, work, chart and timestamp. Accepts LVR-A and NH44-B for single-project views. |
| `GET /api/v1/core/setup` | Includes setup identifiers and series-to-record references so a linked series contributes only once to the chart. |
| `GET /api/v1/ui/launchpad` | Counts visible open and late setup records for the current project selection. |
| `GET /api/v1/ui/home/needs-you` | Classifies pending company series approvals under the company module using the existing workflow inbox. |
| Navigation and registry | Hide the dashboard when the setup feature is disabled. |

The dashboard uses `buildHome`, `ff.core.p0103`, the existing setup flag and `core.settings.view`. Company, project and destination permissions are checked before returning results. No new flags or permission keys were required. The read endpoints do not mutate data.

The opt-in demo seed adds five audited settings to reconcile the reference chart with the records from Prompt 022. Their names, values and states are demo assumptions. Lakeview has invoice rounding and working week in review and a draft default store. NH-44 has a live working week and draft invoice rounding. The chart counts assigned series, individual holiday dates, calendar configurations, open financial years, GST items and project parameters. Series status reflects the approval instance. The calendar configuration and its holiday dates count separately. An unresolved GST place of supply counts as late in the work list. Each missing item contributes to the review bar.

## Server checks

| Result for Sridhar V | Both projects | Lakeview | NH-44 |
| --- | ---: | ---: | ---: |
| Number series | 42 | 24 | 18 |
| Financial year | 2026-27 | Open | Open |
| Holidays in 2027 | 22 | 12 | 10 |
| Open setup checks | 3 | 1 | 2 |
| All / Late / Waiting / Done | 6 / 1 / 1 / 2 | 3 / 0 / 1 / 1 | 3 / 1 / 0 / 1 |
| Live / In review / Draft | 66 / 7 / 3 | 36 / 3 / 2 | 30 / 4 / 1 |
| Launchpad open / late | 4 / 1 | 2 / 0 | 2 / 1 |
| Pending series approvals | 1 | 1 | 0 |

- `tests/core-home.test.js` verified all three selections, links, workflow identity, Indian grouping, launchpad and Needs you. Changing holiday records changed the chart and tiles. Ravi S saw the permitted calendar data only. Kiran J received 403. Invalid syntax returned 422, an unauthorized project returned 403 and disabling the feature returned 404.
- Fresh database migration and seed passed. The first seed wrote 1,115 changes including audit. A copy of the Prompt 022 database applied just the new migration and wrote 15 changes. Both second runs wrote zero. Schema checks, foreign keys, integrity and audit-chain verification passed.
- Database lint checked 56 tables. Permission audit verified registered handlers and 55 permissions across 30 roles. All 59 migration tests passed.
- All 94 unit and integration tests and 147 browser tests passed. The separate runs passed 72 route checks and three dashboard tests. Lint, type checking, build, bundle budget and the full-stack smoke walk passed. The dashboard loads as a separate 5,430-byte JavaScript file.

## Implementation

| File | Change |
| --- | --- |
| `src/server/modules/core/home.js` | Builds the scoped dashboard and registers its read endpoint. |
| `src/server/modules/core/setup.js` | Provisions and audits parameter values and exposes series links. |
| `src/server/modules/registry.js` | Registers the table and dashboard route. |
| `src/server/modules/ui/home.js` | Associates workflow entries with Company set-up. |
| `src/server/modules/ui/routes.js` | Uses scoped dashboard counts in the launchpad. |
| `src/server/modules/ui/navigation.js` | Checks availability before listing the home. |
| `seeds/demo/core.js` | Specifies demo project parameters. |
| `scripts/permission-audit.mjs` | Checks the new route and permission. |
| `tests/foundation-start.test.js` | Tracks the migration and audit totals. |
| `src/client/modules/core/index.js` | Loads the home lazily as the first company entry. |
| `src/client/modules/core/home/homeConfig.js` | Defines tile order, destinations and presentation helpers. |
| `src/client/modules/core/home/CoreHomePage.jsx` | Connects the shared dashboard to the API, with skeletons, retry and an IST timestamp. |
| `src/client/modules/core/home/labels.js` | Provides Telugu dashboard labels. |
| `src/client/modules/core/home/dashboard.css` | Arranges compact controls, chart legend and phone tiles. |
| `src/client/platform/shell/AppShell.jsx` | Preserves explicit Both projects on reload and supplies language and project controls. |
| `src/client/platform/workdesk/AdminPage.jsx` | Hosts the lazy page and passes session context. |
| `src/client/platform/workdesk/ModuleHome.jsx` | Renders server values, project switch, legends, chart and record links. |
| `src/client/platform/workdesk/WorkList.jsx` | Displays the work list heading and Indian-grouped chip totals. |
| `e2e/two-projects-fixture.js` | Signs in through the seeded server and reads available projects. |
| `e2e/core-home.spec.js` | Tests filters, selection, keyboard navigation, reload, permissions, links, XL size and touch targets. |
| `e2e/core-pages.spec.js` | Leaves the five existing pages in the local demo checks. The dashboard now has dedicated signed-in coverage. |
| `docs/erp/DB_CHANGES.md` and `CLS_FULLSTACK_STATUS.md` | Record the migration and module status. |

## Visual review and limits

Compared with 25-core-web and 25-core-phone. The compact shell retains the approved plain text brand and Home, My Work, Chat, My Day and More navigation. The detail panel shows Open. Next step, Photo and Remind are omitted because the existing destination pages lack those actions. New number series opens the existing numbering page, where drafts remain browser-local. The signed-in dashboard reads the server. Browser checks used Chromium viewport sizes, with no physical-device testing. Full-page captures position the phone navigation at the end of the page so it does not cover records.

## Screenshots

- [full-1280](fresh-ui/023/full-1280.png)
- [full-360](fresh-ui/023/full-360.png)
- [full-390](fresh-ui/023/full-390.png)
- [full-768](fresh-ui/023/full-768.png)
- [home-1280](fresh-ui/023/home-1280.png)
- [home-360](fresh-ui/023/home-360.png)
- [home-390](fresh-ui/023/home-390.png)
- [home-768](fresh-ui/023/home-768.png)

Visual approval: pending with the owner
