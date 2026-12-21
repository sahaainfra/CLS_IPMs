# 070 · Item Master reports

## Back end

- `migrations/20261221030000_mdm_tax_reports.up.sql` adds the Step 6 schema, navigation and feature settings.
- `migrations/20261221030000_mdm_tax_reports.down.sql` reverses the changes. Archive company settings, states and dated tax terms before rollback.

- `ui_navigation_entries` adds /admin/items/reports in Masters under ff.mdm.p0603 and mdm.record.view.
- `mdm_items` and `mdm_item_profiles` supply active records and category totals.
- `mdm_changes`, `mdm_work`, `mdm_item_specs` and `wf_instances` supply proposed changes, requests, duplicate checks and approvals.
- `mdm_catalog` supplies approved rates and suppliers.
- `core_signoff_chains` already provides the items chain. The signed-in generator and time are followed by spaces for Procurement Manager and Director.
- `core_report_signoffs` records the request, project, filters, format, file name, total, generator and review history. The shared download log reads this ledger.
- `core_audit` records each sign-off write. Retries use the original request key.

The governance, analysis and partner gates apply to their registers. The new mdm.item.rate.view permission controls whether prices appear in returned fields and columns. The register keeps unavailable reports visible with an access message. Downloads do not initiate approval or create financial events.

### API

- `GET /api/v1/mdm/reports` — Return four tiles, category counts and readable report keys.
- `GET /api/v1/mdm/reports/:key` — Provide one shared interface for all ten report keys.
- `GET /api/v1/mdm/items/register` — Page through active items after applying the filters.
- `GET /api/v1/mdm/item-categories` — Group active records by project and profile category when report=items-by-category.
- `GET /api/v1/mdm/items` — Return requests grouped by month, missing tax details, or inactive and superseded items according to report and status.
- `GET /api/v1/mdm/duplicates` — List open duplicate cases.
- `GET /api/v1/mdm/change-requests` — List proposed changes and workflow status.
- `GET /api/v1/mdm/resource-rates` — Read effective dates and sources with permission-based rate columns.
- `GET /api/v1/mdm/partners/register` — Return approved suppliers.
- `GET /api/v1/mdm/tax/register` — List current HSN and SAC mappings.
- `POST /api/v1/core/report-signoffs` — Check the filtered count or item approval and record the download.
- `GET /api/v1/core/report-downloads` — Read the existing administrator ledger for the new report keys.
- `GET /api/v1/workflow/protocol/signoff` — The print service uses the same workflow sign-off resolver to name the approved item steward.

### Server tests

All ten report keys and their named routes passed. The two projects have 6,420 active items across eight project and category combinations, 23 missing tax details, 14 open duplicates, four approved rate rows and one supplier. The fresh seed includes eight work requests. The tests include further item submissions and reconcile the resulting counts. A stale count returned 409, denied reports returned 403, and duplicate download requests produced a single audit and ledger entry. A signed item card identified Padma L and rejected a different approval ID.

### Samples from the browser

- [item-register-2026-12-21-LVR-A.pdf](samples/070/item-register-2026-12-21-LVR-A.pdf)
- [item-register-2026-12-21-LVR-A.xlsx](samples/070/item-register-2026-12-21-LVR-A.xlsx)

## Files and screens

- `src/server/modules/mdm/routes.js` — Mount the scoped endpoints and return paged results or a PDF.
- `src/server/modules/mdm/index.js` — Declare the new master tables in the module registry.
- `src/client/modules/mdm/MasterPage.jsx` — Connect lists, detail views and revision forms to the new controls.
- `src/client/modules/mdm/labels.js` — Add Telugu labels.
- `src/client/modules/mdm/mdm.css` — Use compact panels and touch controls within the existing shell.
- `docs/erp/NAMES_MAP.md` — Record page paths, permission names and data conventions.
- `docs/erp/CLS_FULLSTACK_STATUS.md` — Update the module inventory and checks.
- `docs/erp/DB_CHANGES.md` — Record the migration and rollback precaution.
- `docs/erp/PERMISSION_BASELINE.json` — Map new permissions to roles.
- `tests/foundation-start.test.js` — Update migration and seeded audit expectations.
- `tests/mdm-reports.test.js` — Exercise the real endpoints and negative cases.
- `src/server/modules/mdm/reports.js` — Apply project and role checks, calculate totals and page the register data.
- `src/server/modules/core/reports.js` — Validate register counts and item approval identity before recording a download.
- `src/server/modules/ui/navigation.js` — Include the Telugu navigation labels and enforce the parent flag.
- `src/shared/mdmReports.js` — Define ten report keys and their data sources.
- `src/client/modules/mdm/index.js` — Register the page and its access requirements.
- `src/client/modules/mdm/Reports.jsx` — Render filters, counts, chart, permission messages, exports and item cards.
- `src/client/platform/print/toXlsx.js` — Count records on each project sheet for designated count columns.
- `src/client/platform/shell/AppShell.jsx` — Retain report filters in the URL.
- `e2e/mdm-reports.spec.js` — Exercise downloads, restored filters, permissions and the report layout.

## Verification

- `npm run migrate` and `erp:db-check` verified 65 migrations, database integrity, foreign keys and the company audit chain in an isolated SQLite database.
- `npm run seed:demo` wrote 53,045 rows including audit entries for the initial setup and zero on the second run.
- Upgrading an isolated 068 database preserved all 6,420 items. The demo update added 1,551 rows including audit records, then zero on replay. The migration and audit checks passed again.
- `npm run erp:db-lint` checked 152 tables. `npm run erp:permission-audit` checked 453 registered method and path pairs, 32 roles and 108 permissions.
- `npm run erp:migration-check` passed 59 tests. Lint, typecheck, production build and the 500,000 byte JavaScript chunk limit passed.
- The test run was split by route name. All 186 unit tests passed. Of 111 other browser cases, 110 passed together. The tablet HR onboarding case timed out under load and passed in 35 seconds on its own with the same 90-second limit.
- Both Item Master Playwright specs passed all 12 cases, including the prior registers and the two new report exports. The route check passed 173 of 174 together. The mobile HR dashboard timed out while loading and passed separately using the same five-second assertion limit. All 285 distinct browser cases passed including the two reruns.
- Browser tests used the Express server, a separate demo database and Chromium. They covered 360, 390, 768 and 1280 px at regular and enlarged text, checked overflow and tested 44 px touch targets.

## Review notes

The LVR-A Plumbing filter produces 610 items. The Excel totals row and all three signature rows were checked. A separate multi-project workbook test verified 610 LVR-A rows and 180 NH44-B rows against the combined count of 790. The A4 landscape PDF has 39 pages and ends with the same total, signature spaces and generator details. The shared print kit marks a multi-record report as unapproved until signed. No Step 6 design images were attached, so the screen uses the repository's compact workdesk conventions.

## Screenshots

![downloads 1280 px](fresh-ui/070/downloads-1280.png)

![downloads 360 px](fresh-ui/070/downloads-360.png)

![downloads 390 px](fresh-ui/070/downloads-390.png)

![downloads 768 px](fresh-ui/070/downloads-768.png)

![reports 1280 px](fresh-ui/070/reports-1280.png)

![reports 360 px](fresh-ui/070/reports-360.png)

![reports 390 px](fresh-ui/070/reports-390.png)

![reports 768 px](fresh-ui/070/reports-768.png)

Visual approval: covered by the owner’s standing approval for queued tasks
