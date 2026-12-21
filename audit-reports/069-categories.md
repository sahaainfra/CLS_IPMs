# 069 · Categories, prefixes and item labels

## Back end

- `migrations/20261221030000_mdm_tax_reports.up.sql` adds the Step 6 schema, navigation and feature settings.
- `migrations/20261221030000_mdm_tax_reports.down.sql` reverses the changes. Archive company settings, states and dated tax terms before rollback.

- `mdm_catalog.details` keeps allowed item types and the optional GL mapping alongside the default HSN, unit, steward and attribute template. Existing categories allow every type until restricted.
- `mdm_items` has a scoped code index for counts and the last five issued codes.
- `core_audit` has an index for category history across draft, decision and revision IDs.
- `mdm_label_settings` holds the company key `mdm.label.size`, width and height in mm, version and audit fields. Default size is 50 × 25 mm.

`ff.mdm.p0603` and `mdm.record.view` gate reads. The new `mdm.item.category.edit` permission belongs to MDSTEW. Label changes require company access and the current version.

Changes use the existing MDM_CHANGE workflow, revisions, idempotent writes, audit trail and final approval hook. No new event type or Accounts posting is required. These records define masters and generate documents. They do not move money.

### API

- `GET /api/v1/mdm/item-categories?withCounts=true` — Return approved categories, stewards, issued counts and up to five descending codes for each project.
- `GET /api/v1/mdm/item-categories/:id/history` — Trace who changed each field and when.
- `GET /api/v1/mdm/label-settings` — Read the current dimensions and edit rights.
- `PUT /api/v1/mdm/label-settings` — Save validated dimensions using optimistic locking.
- `GET /api/v1/mdm/items/:id/label.pdf` — Generate a physical-size QR label with the item code and project.
- `POST /api/v1/mdm/items` — Enforce the allowed types from the selected category.
- `GET /api/v1/mdm/pages/categories` — List scoped records and form choices.
- `GET /api/v1/mdm/pages/categories/record` — Read one record and its revision details.
- `POST /api/v1/mdm/pages/categories` — Create a draft after validating the fields.
- `PUT /api/v1/mdm/pages/categories` — Edit a draft or start a revision with version checks.
- `POST /api/v1/mdm/pages/categories/submit` — Submit for independent approval.

### Server tests

The category tests passed. Cement in LVR-A has two codes, CEM-00019 and CEM-00004. An attempt to change CEM returned 409. Access checks returned 403 for a denied role and 404 for an out-of-project record. PDF dimensions matched the default and a saved 65 × 38 mm setting. The validation suite rejected an invalid size. A 203 dpi render of the default label decoded to CEM-00019.

[Download the 50 × 25 mm QR label](samples/069/CEM-00019.pdf)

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
- `src/client/platform/api/client.js` — Permit encoded project and company identifiers on two scoped paths.
- `e2e/mdm-pages.spec.js` — Check the master pages, draft flow, navigation and text sizes.
- `src/server/modules/mdm/categories.js` — Read issued codes, follow the audit history, lock used prefixes and render QR labels.
- `src/server/modules/mdm/catalog.js` — Validate the prefix, steward and allowed item types.
- `src/server/modules/mdm/items.js` — Validate a new request against its category.
- `src/server/modules/mdm/pages.js` — Check uniqueness and lock the original prefix before publication.
- `src/server/modules/mdm/revisions.js` — Keep the original revision identity when an unused prefix changes.
- `src/client/modules/mdm/Categories.jsx` — Group categories by material family and show recent codes, history and label settings.
- `src/client/modules/mdm/Reports.jsx` — Provide QR label downloads on an item.
- `src/client/modules/mdm/ItemForm.jsx` — Offer only the item types permitted by the category.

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

The server rule and existing numbering convention specify two to six uppercase letters. The screen follows that rule despite a conflicting reference to digits in the brief. Uniqueness follows the existing project scope. The tree counts codes actually issued with the category prefix. Older ITM codes still count in the broader profile categories on the reports page. GL mappings are optional until Finance setup.

## Screenshots

![categories 1280 px](fresh-ui/069/categories-1280.png)

![categories 360 px](fresh-ui/069/categories-360.png)

![categories 390 px](fresh-ui/069/categories-390.png)

![categories 768 px](fresh-ui/069/categories-768.png)

![cement 1280 px](fresh-ui/069/cement-1280.png)

![cement 360 px](fresh-ui/069/cement-360.png)

![cement 390 px](fresh-ui/069/cement-390.png)

![cement 768 px](fresh-ui/069/cement-768.png)

![item label 1280 px](fresh-ui/069/item-label-1280.png)

![item label 360 px](fresh-ui/069/item-label-360.png)

![item label 390 px](fresh-ui/069/item-label-390.png)

![item label 768 px](fresh-ui/069/item-label-768.png)

Visual approval: covered by the owner’s standing approval for queued tasks
