# Item Master dashboard and registers · 064–065

## Database and API

| Migration or table | Change |
| --- | --- |
| `20261220051900_mdm_pages` | Adds the two tables below, indexes, eight navigation paths and the Item Master flag. The down script restores the old pay component gate and removes the new catalogues. Export the new data before rollback. |
| `mdm_item_profiles` | Adds a category and unit to each imported or approved item using the existing item ID. |
| `mdm_changes` | Stores drafts, approvals, effective dates, GST in thousandths of a percent and the source version for edits. A partial unique index protects approved master codes and effective dates. |
| `mdm_items` | Remains the source of live items. Final approval publishes an item or retires the duplicate code. The original record remains available for audit. |
| `mdm_work` | Retains the seeded request, duplicate, supplier, bank and rate records. The dashboard shows the six assigned examples. The registers include the remaining work. |
| `ui_work_items` | Stores assignments, record links and completion for the shared home feed. |
| `wf_instances` and `wf_tasks` | Supply current decisions, the next reviewer and the approval history. |
| `core_revisions` and `core_revision_lines` | Store baselines, reasoned revisions and comparisons. An imported item gets its baseline on first revision, without a fabricated approval. |
| `core_feature_flags` | Enables `ff.mdm.p0603` in development, test and the demo company. The default stays off. |
| `ui_navigation_entries` | Registers the dashboard and six pages in Masters. New item is a permitted action and has no separate menu row. |
| `ui_dashboard_downloads` | Records Item Master snapshots through the existing print service. |

All API paths below are relative to `/api/v1`. The module checks the signed-in company, project and permission before reading data or accepting a write. Writes use an idempotency key and audit trail. Invalid inputs return 422, denied access returns 403 and version conflicts return 409.

| Route | Purpose |
| --- | --- |
| `GET /mdm/home?projectId=` | Returns permitted tiles, counts, work, current workflow steps, category chart, standard dashboard sections and timestamp. |
| `GET /mdm/pages/:key` | Searches, sorts and pages the selected register. Filters and totals use the same database queries as the dashboard. |
| `GET /mdm/pages/:key/record?id=` | Returns details, edit rights, available history and workflow identity. |
| `POST /mdm/pages/:key` | Validates and creates a draft. Item and request numbers come from the shared number service. |
| `PUT /mdm/pages/:key` | Checks the version and edits a draft or opens a revision of a live record. |
| `POST /mdm/pages/:key/submit` | Sends a draft to the existing FIN_MASTER chain, Accounts Manager then CFO. |
| `GET /ui/navigation` | Lists permitted menu entries and action destinations. |
| `GET /ui/launchpad` | Supplies the scoped open and late counts. |
| `GET /ui/home/needs-you` | Includes assigned work and workflow decisions for the signed-in user. |
| `GET /core/numbering/preview` | Shows the next item code without consuming it. |
| `GET /workflow/protocol` | Shows history, current reviewers and permitted actions. |
| `POST /workflow/tasks/:id/act` | Approves, rejects or returns through the shared protocol. |
| `POST /workflow/instances/:id/resubmit` | Restarts the approval cycle after a return. |
| `GET /core/revisions/compare` | Compares selected versions in the history panel. |
| `POST /core/report-signoffs` | Checks the Item Master flag and view permission, applies the items sign-off chain and logs PDF or Excel downloads. |
| `GET /pay/components` and component detail | Keep the previous Payroll reader roles through `pay.payroll.view` after Item Master access was expanded. |

### Server tests

The four tests in `tests/mdm-home.test.js` and `tests/mdm-routes.test.js` passed. They exercise the real HTTP server for each register, both projects, permission denial, flag removal, scoped comparisons, stale edits, request replay, validation and two independent approvals. They verify the live item and unit stay unchanged until the second decision, and that PDF and Excel sign-offs have three entries.

| Dashboard metric | Both projects | Lakeview Residency | NH-44 Bridge Package |
| --- | ---: | ---: | ---: |
| Items in use | 6,420 | 3,980 | 2,440 |
| New item requests | 8 | 5 | 3 |
| Duplicates to merge | 14 | 9 | 5 |
| Missing HSN or GST | 23 | 15 | 8 |
| Civil materials | 3,050 | 1,840 | 1,210 |
| Electrical | 1,160 | 920 | 240 |
| Plumbing | 790 | 610 | 180 |
| Plant spares | 1,420 | 610 | 810 |

The dashboard has six work rows, including one late, one waiting and two done. The remaining two are in progress. A project manager sees only their project and has no duplicate tile. The launchpad shows four open and one late for an authorised steward across both projects.

## Screens

The six paths had no prior components for an initial 360 px inspection. Each uses the list pattern. Compact rows open a record in place on phones. Desktop shows the register beside the selected record. Search, sort, page, dashboard filter and selection are stored in the address. The item editor uses approved master options and previews the next code. Tax screens ask for adviser confirmation.

| Path | Register key | Access |
| --- | --- | --- |
| `/mdm/home` | Dashboard | `mdm.record.view` |
| `/admin/master-data/change-requests` | `change-requests` | `mdm.record.view` |
| `/admin/master-data/duplicates` | `duplicates` | `mdm.governance.view` |
| `/admin/master-data/common/uom` | `uom` | `mdm.record.view` |
| `/admin/master-data/common/gst-rates` | `gst-rates` | `mdm.record.view` |
| `/admin/master-data/common/hsn-sac` | `hsn-sac` | `mdm.record.view` |
| `/admin/items` | `items` | `mdm.record.view` |
| `/admin/items/new` | New item | `mdm.item.create` |

The repository had no `ff.mdm.p0603` or `mdm.governance.view` entry, so this change registers the requested names. It retains `ff.mdm.register` for the earlier register endpoint. The existing `mdm.item.create` permission is the maker gate for these six registers. Duplicate writes require both maker and governance access. No change to these masters posts money.

## Files changed

| File | Change |
| --- | --- |
| `migrations/20261220051900_mdm_pages.up.sql` | Installs the schema, indexes, flag and menu rows. |
| `migrations/20261220051900_mdm_pages.down.sql` | Reverses the migration. |
| `src/server/modules/mdm/index.js` | Registers the two new tables. |
| `src/server/modules/mdm/routes.js` | Mounts the home, list, record, draft, edit and submission handlers. |
| `src/server/modules/mdm/home.js` | Aggregates assignments, approval state, scoped counts and category bars using buildHome. |
| `src/server/modules/mdm/pages.js` | Checks access, validates fields, numbers requests, fetches lists and publishes approved changes. |
| `src/server/modules/mdm/revisions.js` | Connects the live versions to the shared revision service. |
| `src/server/modules/mdm/service.js` | Registers workflow handlers, imports item profiles and closes handled tasks. |
| `src/server/modules/ui/home.js` | Respects the feature gate for assigned Item Master work. |
| `src/server/modules/ui/routes.js` | Supplies launchpad counts. |
| `src/server/modules/ui/navigation.js` | Adds Telugu menu names. |
| `src/server/modules/core/flags.js` | Adds the module flag to the runtime and demo registry. |
| `src/server/modules/core/reports.js` | Authorises Item Master snapshots and selects the items sign-off chain. |
| `src/server/modules/pay/components.js` | Limits pay component reads to Payroll viewers. |
| `src/server/modules/pay/routes.js` | Declares the matching permissions for the register and history. |
| `seeds/demo/mdm.js` | Seeds approved units, dated GST, HSN/SAC, item categories and assignments for both projects. |
| `src/shared/mdmPages.js` | Defines page metadata, categories, filters and record links. |
| `src/client/modules/mdm/index.js` | Registers the lazy dashboard, six pages and New item destination. |
| `src/client/modules/mdm/home/homeConfig.js` | Maps tile destinations, permissions, Indian number formatting and record display. |
| `src/client/modules/mdm/home/MdmHomePage.jsx` | Uses the shared scoped dashboard. |
| `src/client/modules/mdm/MasterPage.jsx` | Implements the six registers with search, sort, forms, revisions and approvals. |
| `src/client/modules/mdm/labels.js` | Supplies Telugu labels. |
| `src/client/modules/mdm/mdm.css` | Handles phone tiles, compact actions and the desktop detail panel. |
| `src/client/modules/updates/Dashboard.jsx` | Uses the items print chain and Indian number grouping. |
| `src/client/modules/updates/Review.jsx` | Shows the submitted record values to approvers. |
| `src/client/platform/shell/AppShell.jsx` | Connects protected pages, breadcrumbs and list query parameters. |
| `src/client/platform/workdesk/ModuleHome.jsx` | Places the main phone action after the tiles. |
| `src/client/platform/workdesk/WorkList.jsx` | Includes the work-list heading on Item Master. |
| `src/client/platform/workdesk/CodeCard.jsx` | Prevents the preview refresh button from submitting the item form. |
| `docs/erp/DB_CHANGES.md` | Records the forward and rollback scope. |
| `docs/erp/FLAGS.md` | Documents flag defaults. |
| `docs/erp/NAMES_MAP.md` | Lists the page, permission and flag mappings. |
| `docs/erp/PERMISSION_BASELINE.json` | Adds governance access and lists the permitted master readers. |
| `scripts/permission-audit.mjs` | Checks all new route registrations. |
| `scripts/fullstack_smoke.mjs` | Checks dashboard counts against the filtered registers. |
| `tests/foundation-start.test.js` | Checks migration, feature and audit counts after the seed changes. |
| `tests/mdm-home.test.js` | Verifies dashboard data, project scope, role visibility, launchpad, needs-you and both export types. |
| `tests/mdm-routes.test.js` | Tests the six record workflows, revisions, comparisons, flag and negative paths. |
| `e2e/mdm-home.spec.js` | Exercises dashboard filters, details, navigation, downloads and hidden access. |
| `e2e/mdm-pages.spec.js` | Exercises list and form layouts, version comparison and item submission at four widths. |
| `e2e/super-admin.spec.js` | Waits for submission to add a requisition before selecting a row on the second phone width. |

## Verification

The first browser and route runs overlapped. The two HR scenarios timed out. At 390 px the unit test selected the draft left by the 360 px pass, and the requisition test selected an older row before its new request had loaded. The unit test now targets a different approved unit for each phone width. The requisition test waits for the list count to increase. All 15 checks in the targeted rerun passed, including both HR scenarios, both Item Master suites and Super Admin on mobile, tablet and desktop.

| Check | Result |
| --- | --- |
| `npm run migrate` | 63 migrations applied to a fresh database. |
| Demo seed run twice | 50,863 rows including audit on the first run, zero new rows on the second. |
| `npm run erp:db-check` | Integrity, foreign keys, schema, checksums and the CLS audit chain verified. |
| `npm run erp:migration-check` | 59 passed. |
| `npm run erp:db-lint` | 147 tables checked. |
| `npm run erp:permission-audit` | 433 registered method and path pairs, 32 roles and 100 permissions. |
| `npm run lint` | Passed. |
| `npm run typecheck` | Passed. |
| `npm run build` | Production bundle built. Vite reported non-fatal library directive warnings. |
| `node scripts/fullstack_smoke.mjs` | Passed dashboard-to-list checks, the app frame, approval flows, Payroll downloads and audit chain verification. |
| Running development server | Health returned OK for the database and all 63 migrations. The signed-in steward could open all six lists and their records in both projects. |
| `npm test` | The final run passed all 179 unit tests and 276 Playwright checks, including the 165 route checks, the compact layout and the shell visual suite. |
| `npm run erp:route-check` | The initial standalone run passed 163 of 165. Both failing cases were corrected and passed in the complete browser run. All nine checks passed in the final targeted route rerun for Item Master and Super Admin. |
| Item Master browser checks | All six passed. The mobile project covers 360 and 390 px, tablet covers 768 px and desktop covers 1280 px. The checks exercise normal and XL text, overflow, 44 px touch targets, console errors, list navigation, draft submission, comparison and both dashboard downloads. |

## Owner review

The dashboard uses the shared dashboard standard, including prior-month comparison when a previous sample exists, a breakdown of each count, alerts, approval age, changes, stale marking and signed snapshots. The budget area retains the shared Step 12 placeholder. No prior-month data was invented. Owner labels come from the user directory, so the short examples Admin and Ravi display as Admin CLS and Ravi S.

The dashboard provides Open and New item. The existing records lacked direct next-step, camera and reminder handlers. Approval and revision actions are on the record. Revision attachments use the shared file service. Duplicate approval retires the second code and retains its history. The app has no downstream stock ledger migration at this step.

The original reference images `26-mdm-web.png` and `26-mdm-phone.png` were unavailable. Layout checks used the written specifications and the shared workdesk. The search placeholder and sort selector were shortened or widened after review at 360 px.

## Screenshots

The review package includes all four widths. The links below show the smallest phone and desktop.

| Screen | 360 × 740 | 1280 × 800 |
| --- | --- | --- |
| Dashboard | [Phone](fresh-ui/064/home-360.png) | [Desktop](fresh-ui/064/home-1280.png) |
| Master Change Requests | [Phone](fresh-ui/065/change-requests-360.png) | [Desktop](fresh-ui/065/change-requests-1280.png) |
| Duplicate Candidates | [Phone](fresh-ui/065/duplicates-360.png) | [Desktop](fresh-ui/065/duplicates-1280.png) |
| Units of Measure | [Phone](fresh-ui/065/uom-360.png) | [Desktop](fresh-ui/065/uom-1280.png) |
| GST Rates | [Phone](fresh-ui/065/gst-rates-360.png) | [Desktop](fresh-ui/065/gst-rates-1280.png) |
| HSN/SAC Codes | [Phone](fresh-ui/065/hsn-sac-360.png) | [Desktop](fresh-ui/065/hsn-sac-1280.png) |
| Item Master | [Phone](fresh-ui/065/items-360.png) | [Desktop](fresh-ui/065/items-1280.png) |
| New item | [Phone](fresh-ui/065/new-item-360.png) | [Desktop](fresh-ui/065/new-item-1280.png) |

Visual approval: pending with the owner
