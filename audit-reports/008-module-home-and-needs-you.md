# 008 · Module home and Needs you today

Sign in as `mahesh.r` in the isolated CLS Infra demo. Initially there are two open items across both projects. Selecting Lakeview leaves one task and no late items. NH-44 has one overdue cost alert. The existing phone layout uses **See all** to reach the My Work filters. On tablet and desktop the Home tiles also open filtered work.

## Server and data

- `src/server/platform/widgets/home.js` exports `buildHome(actor, { module, projectId, sections })`. Pass the module view permission, project catalogue and a loader. The loader receives only authorised projects and one UTC snapshot time. Tile providers can declare a narrower permission. A denied provider never runs.
- `GET /api/v1/ui/home?projectId=all` returns the module, projects, tiles, chips, work, chart and snapshot time with personal totals and project and module breakdowns. The UI service is registered in the module registry. Only the UI module gets a home endpoint at this step.
- `GET /api/v1/ui/home/needs-you?projectId=all` returns open items, totals and snapshot time from the same service. Both accept a project ID or code and default to all permitted projects. Malformed project filters return 422, unauthenticated calls 401 and denied access 403. Responses disable caching.
- The two routes use `ui.home.view` for all 30 roles. The `ff.ui.home` gate is enabled in development, test and the opt-in demo company. Staging and production remain off. Workflow and file permissions, feature gates, project membership, assignment, delegation and file access still apply.
- The workflow tasks and approval inbox share the unpaged provider. A returned document belongs to its maker. Completed workflow records stay available under Done. The file service supplies readable unlinked images belonging to the uploader. The aggregate uses indexed primary keys and one grouped SQL statement per batch of up to 500 authorised rows. The open list sorts by descending due date with undated photos last. Calendar deadlines use India time.
- Migration files are `migrations/20261218200000_ui_home.up.sql` and `migrations/20261218200000_ui_home.down.sql`. The new `ui_work_items` table stores id, company_id, user_id, project_id, module, kind, title, detail, due, link, permission, completed_at, created_at, created_by, updated_at, updated_by, deleted_at and version. Indexes cover assignee, project catalogue, workflow and photo lookups. Rollback removes this table, the added indexes and migration-owned defaults. Preserve assigned work before rollback.
- `seeds/demo/home.js` supplies four demo tasks and alerts via the audited internal producer. Stable source IDs make retries inert. The dashboard is read-only and emits no new events. Existing workflow and upload actions keep their own write and event handling.

## Interface

| File under src/client | Change |
| --- | --- |
| platform/workdesk/useModuleHome.js | Fetch one scoped snapshot, cancel superseded requests, retry and refresh after file sync. |
| platform/workdesk/HomeWidgets.jsx | Display server tiles and project chart points. |
| platform/workdesk/ModuleHome.jsx | Bind server chips, steps, chart and record links to the shared work desk. |
| platform/workdesk/WorkList.jsx | Use server chip and project counts. |
| platform/workdesk/ApprovalProtocol.jsx | Skip the standalone request when the inbox already has data. |
| platform/workdesk/RecordFiles.jsx | Use the existing gallery to inspect an authorised photo. |
| platform/shell/AppShell.jsx | Connect Home, My Work, search, the existing bell and deep links. |
| modules/ui/home/homeConfig.js | Keep tile order and declare the home feature. |
| modules/ui/home/labels.js | Supply English and Telugu widget labels. |
| modules/ui/LaunchpadPage.jsx | Show personal totals and work in the existing layout. |
| modules/workflow/Approvals.jsx | Page the supplied approvals and keep the independent inbox available. |

## Scope and checks

The checkout had no launchpad, bell or widget HTTP handlers to reuse. The existing bell uses the same personal records. The project catalogue currently uses the two demo projects unless a project provider is supplied. Cost and expiry alerts are seeded examples with project links. Procurement order values are unavailable, so the spend tile displays a dash and explains why. Other modules keep their existing previews until their own dashboard prompts. The signed-out standalone fixture still uses its local sample data.

The local development server returned HTTP 200 on 12 authenticated calls per endpoint during concurrent tests. The maximum observed round trips were 225 ms for Home and 211 ms for Needs You. These measurements cover the demo dataset.

| Check | Result |
| --- | --- |
| npm run migrate and npm run seed:demo | 10 migrations installed. Repeat seed verified. |
| npm run lint and npm run typecheck | Passed |
| npm run build | Passed. Vite warned about a 693 kB minified JavaScript chunk. |
| npm test | 70 unit tests and 99 browser tests passed in the full run. |
| npm run test:unit | 73 passed on the final code, including three additional regression cases. |
| npm run erp:migration-check | 58 passed, including all 10 personal home tests. |
| npm run erp:db-lint | 37 tables checked |
| npm run erp:permission-audit | Both new routes, 30 roles and 50 permissions checked |
| npm run erp:route-check | 42 passed on mobile, tablet and desktop. This repeats a subset of the browser suite. |
| Additional browser checks | Verified the photo filter, notification link and upload through to the signed image preview in an isolated database. |

The repository has no erp:db-baseline script or e2e/cls-page-helpers.js file. The database lint and migration round trip cover the schema. The existing everySize helper in e2e/admin-checks.js runs the dashboard checks with overflow and minimum 44 px target assertions, including enlarged text. No pull request was created.

## Screenshots

| Screen | 360 × 740 | 390 × 844 | 768 × 1024 | 1280 × 800 |
| --- | --- | --- | --- | --- |
| Home | [360](fresh-ui/008/home-360.png) | [390](fresh-ui/008/home-390.png) | [768](fresh-ui/008/home-768.png) | [1280](fresh-ui/008/home-1280.png) |
| My Work | [360](fresh-ui/008/work-360.png) | [390](fresh-ui/008/work-390.png) | [768](fresh-ui/008/work-768.png) | [1280](fresh-ui/008/work-1280.png) |

Visual approval: not needed for this prompt (no visual change)
