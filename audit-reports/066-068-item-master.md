# Item Master · 066–068

## Database and API

The database keeps requests separate from live items. Submitting a request returns its change number, the next available code as a preview and the named steward. Final approval issues the category code and publishes the live item in the same transaction. This follows the explicit approval-only test in 068. The screen instructions also describe issuing a code on submission. The receipt labels the code as a preview because another approval can take that number first.

| Database object | Change |
| --- | --- |
| `migrations/20261221020000_mdm_catalog.up.sql` | Adds the two tables below, the matching index, a workflow definition and eight navigation entries. Changes the New item gate to `mdm.record.view`. |
| `migrations/20261221020000_mdm_catalog.down.sql` | Removes those additions and restores the earlier New item gate. Use the rollback before operational use. An existing workflow can reference the definition and prevent removal. |
| `mdm_catalog` | Stores categories, legacy imports, dated resource prices, partners and bank requests with company, project, code, name, details, state, effective date, price in paise, revision source and version. Only one approved row per project, register, code and effective date is allowed. |
| `mdm_item_specs` | Links the request to the category version, steward and approved item. Reorder level and quantity use integer thousandths. |
| `mdm_changes` | Keeps the request, specification, conversion factors, brands, tracking, reason and duplicate acknowledgement with the change number until approval. |
| `mdm_items` | Receives approved items and original legacy codes. The new `mdm_check_name` index covers company, project, usage, name and HSN for non-deleted rows. |
| `mdm_item_profiles` | Supplies the unit and category group used by the dashboard. |
| `core_number_series`, `core_number_counters`, `core_number_issues` | Preview leaves counters unchanged. Issuance is atomic. A legacy import can raise a series counter to protect the old code. |
| `wf_definitions`, `wf_instances`, `wf_tasks` | The MDM_STEWARD definition limits review to the category steward or eligible cover, excludes the maker and preserves each cycle. Other registers retain FIN_MASTER, Accounts Manager then CFO. |
| `core_revisions`, `core_revision_lines` | Record the first approved item as Rev 0 with its workflow. Categories, partners and rates use the existing revision, comparison and approval services. |
| `core_files`, `core_file_meta`, `core_record_files` | The existing upload and attachment services link an image to the request with purpose OTHER and kind ITEM_PHOTO. Project, creator and access checks apply. |
| `ui_navigation_entries`, `ui_work_items` | Expose permitted pages and send pending work to the steward or returned work to the maker. Completed work leaves the open queue. |

The existing `ff.mdm.p0603` gate applies throughout. The four added permissions cover migration, rate analysis, partner maintenance and the partner queue. The role assignments below are inferred from the existing master-data roles. Stewards write the registers. Finance reviewers have access to the records they approve. Project managers, project directors and directors also have rate visibility in their scope. Project-level access is checked on the server.

All paths below start with `/api/v1`. The five register keys are `categories`, `migration`, `rates`, `partners` and `approvals`. Item screens also use `items`.

| Method and path | Purpose |
| --- | --- |
| GET `/mdm/items/next-code?categoryId=` | Returns prefix, next code and reserved=false for an approved, accessible category. |
| POST `/mdm/items/check` | Checks the specification and searches active items by normalized word order, similarity, attributes, HSN and brand. The form waits 600 ms after input. |
| POST `/mdm/items` | Saves a draft, submits a request, or sends a corrected return for another cycle. A duplicate returns 409 DUPLICATE_WARNING until acknowledged. |
| GET `/mdm/pages/:key` | Returns the project-scoped register, total, access rights and approved menu choices. Items include category templates and their defaults. |
| GET `/mdm/pages/:key/record?id=` | Returns record details, approval state, available history, item progress or a partner's permitted bank changes. |
| POST `/mdm/pages/:key` | Validates a register draft and stores a replay receipt. |
| PUT `/mdm/pages/:key` | Edits a versioned draft or begins a revision of a published master. |
| POST `/mdm/pages/:key/submit` | Revalidates a draft and starts the registered protocol. |
| GET `/mdm/home` | Permits the New item action for scoped readers and shows the request's current step. |
| GET `/ui/navigation` | Provides the permitted menu, record and form paths with Telugu labels. |
| GET `/workflow/protocol` | Provides reviewers, decisions and available actions for the selected record. |
| POST `/workflow/tasks/:id/act` | Approves, returns or rejects through the shared protocol and final approval hook. |
| POST `/workflow/instances/:id/resubmit` | Starts the next review cycle on a returned record. |
| GET `/core/revisions/compare` | Compares permitted versions. |
| POST `/core/files/uploads` | Starts an owner-scoped photo upload. |
| PUT `/core/files/uploads/:id` | Transfers file chunks with the upload offset. |
| POST `/core/files/uploads/:id/complete` | Validates the image and produces the file identifier. |
| GET `/core/record-files` | Shows the submitted photo to permitted viewers. The item service attaches it during the request transaction. |

The standard write path checks the feature flag, company, project, permission, input and version. The tests cover 403, 404, 409 and 422 responses, repeat requests and two independent finance decisions. The existing workflow and audit services record each decision. A rate quotation or a change to partner details creates no payment or ledger posting.

### Server results

All six HTTP scenarios in `tests/mdm-routes.test.js` passed, including both projects, the new registers, bank review, mismatched units, invalid grade, duplicate confirmation, the photo link and denial of unauthorised access. The query “Cement OPC 53 50kg” matched CEM-00004, “OPC 53 Grade Cement 50 kg”. The read-only preview and first approved code were CEM-00020. A separate import and send-back test advanced the series past CEM-00035 and verified the same request number through cycle 2. Duplicate checks stayed below 600 ms on the demo data.

## Screens

| Prompt | Path | Pattern and behaviour |
| --- | --- | --- |
| 066 | `/admin/items/item` | Record with item code, status, five steps, key facts, specification, photo, revision history and approval actions. |
| 066, 068 | `/admin/items/new` | Guided phone form with four parts. The wider layout shows all sections, a category search, server preview, duplicate cards and stock controls. |
| 066 | `/admin/items/categories` | List and editor for category group, code prefix, steward, tax defaults and template rules. |
| 066 | `/admin/items/migration` | List and single-record import with the original code, source and approval. |
| 066 | `/admin/rate-library` | List of resources with quoted rupees, unit, source and effective date. |
| 066 | `/admin/partners` | Partner list with registration and detail links. |
| 067 | `/admin/partners/partner` | Partner 360 record with optional GSTIN, change history, bank requests and protocol. |
| 067 | `/admin/partners/new` | Registration form with project, code, name, type, city and optional GSTIN. |
| 067 | `/admin/partners/approvals` | Review list of pending partners and bank changes. Bank entries hold the bank name and final four digits only. |

At 360 px the previous New item form showed a generic ITM preview before the name and category. The other eight routes had no existing screen to inspect. The new phone layout folds the project and item type into an editable summary after category selection. It puts the duplicate card below the name and keeps actions above the five-place bottom bar. The camera precedes the gallery. The shared upload queue retains photos during connectivity loss. Sending the request requires a connection.

### Changed files

Paths below are relative to the repository root. Both migration files are described above.

| File | Change |
| --- | --- |
| `src/server/modules/mdm/access.js` | Centralizes company, project, page and write checks. |
| `src/server/modules/mdm/catalog.js` | Validates templates, steward, rate, migration, partner and bank data and applies imports. |
| `src/server/modules/mdm/items.js` | Previews, checks, submits, attaches and publishes guided requests. |
| `src/server/modules/mdm/index.js` | Registers the two new tables. |
| `src/server/modules/mdm/pages.js` | Extends the existing list, detail, validation, assignment and approval services. |
| `src/server/modules/mdm/revisions.js` | Scopes revisions and captures the first approved item with its decision. |
| `src/server/modules/mdm/routes.js` | Registers three item endpoints with the existing HTTP service. |
| `src/server/modules/mdm/service.js` | Adds file access checks and protects the legacy import service. |
| `src/server/modules/mdm/home.js` | Aligns dashboard action visibility and request progress. |
| `src/server/modules/core/numbering/service.js` | Provides non-reserving previews and protects imported suffixes. |
| `src/server/platform/workflow/chains.js` | Defines the steward step. |
| `src/server/platform/workflow/service.js` | Accepts an optional assigned reviewer from the owning service. |
| `src/server/platform/workflow/repository.js` | Restricts candidates to an assigned holder and eligible delegates when specified. |
| `src/server/modules/ui/navigation.js` | Adds Telugu menu text. |
| `src/server/app.js` | Returns DUPLICATE_WARNING for the item conflict. |
| `src/shared/mdmPages.js` | Defines the register metadata, paths, item types and optional fields. |
| `src/client/modules/mdm/index.js` | Maps register and action paths to the lazy page. |
| `src/client/modules/mdm/MasterPage.jsx` | Connects records, filters, editors, approval protocol, file access and revisions. |
| `src/client/modules/mdm/ItemForm.jsx` | Implements the four guided sections, camera, acknowledgement and receipt. |
| `src/client/modules/mdm/home/homeConfig.js` | Uses the required record permission on the dashboard action. |
| `src/client/modules/mdm/labels.js` | Adds Telugu translations. |
| `src/client/modules/mdm/mdm.css` | Styles the compact and larger layouts using shared tokens. |
| `seeds/demo/mdm.js` | Seeds both projects and updates the untouched earlier cement demo label. |
| `docs/erp/DB_CHANGES.md` | Lists migration and rollback considerations. |
| `docs/erp/FLAGS.md` | Documents the scope of the existing gate. |
| `docs/erp/NAMES_MAP.md` | Lists routes, permissions and template examples. |
| `docs/erp/PERMISSION_BASELINE.json` | Registers four role mappings. |
| `tests/foundation-start.test.js` | Updates migration and seed audit expectations. |
| `tests/demo-two-projects.test.js` | Covers both seeded bank request numbers. |
| `tests/mdm-routes.test.js` | Adds register, steward, image and return-cycle tests. |
| `e2e/mdm-home.spec.js` | Checks the guided entry from the dashboard. |
| `e2e/mdm-pages.spec.js` | Checks all nine routes, both text sizes, draft editing, registration, matching, photo and submission. |

## Verification

| Check | Result |
| --- | --- |
| Migrate | All 64 migrations applied to a fresh database. The second pass had nothing to apply. |
| Demo seed | 51,698 rows including audit on a fresh database. Repeated runs wrote zero rows. A copy of the preceding 63-migration demo upgraded successfully, then replayed with zero writes. |
| Database checks | 149 tables, 64 checksums, foreign keys, integrity and the company audit chain passed. |
| Migration suite | 59 passed, including down and up. |
| Permission audit | 436 registered method and path pairs, 32 roles and 104 permissions. |
| Static checks | Lint, typecheck and production build passed. The bundler warned about dependency directives. |
| Smoke test | The full-stack walk passed, including dashboard counts, approvals, files and audit verification. |
| Full unit run | 182 passed. The final duplicate lookup took 22 ms. |
| Guided form and register checks | Six passed across mobile, tablet and desktop, including the XL layout and image upload. The dashboard suite adds three passing checks. |
| Production assets | Every JavaScript chunk passed the 500,000-byte budget. |
| Running service | The health endpoint returned OK with 64 migrations. Gopal R could access all nine navigation entries and the five new registers and records in both projects. |
| Full browser run | 278 of 279 passed. The tablet navigation test timed out waiting for the global search dialog. |
| Standalone route suite | All 168 passed. The tablet search scenario passed unchanged in 2.5 seconds. Across both runs, all 279 browser scenarios passed at least once. |
| Review gallery | All 52 images and the internal links loaded. Both phone and desktop layouts passed the width-switch and overflow checks. |

### Review notes

The original Step 6 design pictures were absent. Review used the written specification and the shared workdesk. The bank review records an account ending and two decisions. It does not store complete bank credentials or send money. Camera testing uses a synthetic image. Physical camera and GPS behaviour need field verification.

The previous default local database had an incompatible Payroll migration history. It was left untouched. The ignored development configuration points at `data/mdm-068.sqlite` and uses the opt-in demo seed. Neither local configuration nor database contents are included in the patch.

## Screenshots

The gallery includes 360, 390, 768 and 1280 px widths. On wider screens the final form capture includes the full page.

| Screen | 360 × 740 | 390 × 844 | 768 × 1024 | 1280 desktop |
| --- | --- | --- | --- | --- |
| Item | [360 px](fresh-ui/066/item-360.png) | [390 px](fresh-ui/066/item-390.png) | [768 px](fresh-ui/066/item-768.png) | [1280 px](fresh-ui/066/item-1280.png) |
| Item Categories & Attribute Templates | [360 px](fresh-ui/066/categories-360.png) | [390 px](fresh-ui/066/categories-390.png) | [768 px](fresh-ui/066/categories-768.png) | [1280 px](fresh-ui/066/categories-1280.png) |
| Item Migration | [360 px](fresh-ui/066/migration-360.png) | [390 px](fresh-ui/066/migration-390.png) | [768 px](fresh-ui/066/migration-768.png) | [1280 px](fresh-ui/066/migration-1280.png) |
| Resource Rate Library | [360 px](fresh-ui/066/rates-360.png) | [390 px](fresh-ui/066/rates-390.png) | [768 px](fresh-ui/066/rates-768.png) | [1280 px](fresh-ui/066/rates-1280.png) |
| Business Partners | [360 px](fresh-ui/067/partners-360.png) | [390 px](fresh-ui/067/partners-390.png) | [768 px](fresh-ui/067/partners-768.png) | [1280 px](fresh-ui/067/partners-1280.png) |
| Partner 360 | [360 px](fresh-ui/067/partner-360.png) | [390 px](fresh-ui/067/partner-390.png) | [768 px](fresh-ui/067/partner-768.png) | [1280 px](fresh-ui/067/partner-1280.png) |
| Partner Registration | [360 px](fresh-ui/067/registration-360.png) | [390 px](fresh-ui/067/registration-390.png) | [768 px](fresh-ui/067/registration-768.png) | [1280 px](fresh-ui/067/registration-1280.png) |
| Partner Approvals & Bank Changes | [360 px](fresh-ui/067/approvals-360.png) | [390 px](fresh-ui/067/approvals-390.png) | [768 px](fresh-ui/067/approvals-768.png) | [1280 px](fresh-ui/067/approvals-1280.png) |
| New item · What is it | [360 px](fresh-ui/068/part-1-360.png) | [390 px](fresh-ui/068/part-1-390.png) | [768 px](fresh-ui/068/part-1-768.png) | [1280 px](fresh-ui/068/part-1-1280.png) |
| New item · Name and details | [360 px](fresh-ui/068/part-2-360.png) | [390 px](fresh-ui/068/part-2-390.png) | [768 px](fresh-ui/068/part-2-768.png) | [1280 px](fresh-ui/068/part-2-1280.png) |
| New item · Tax and stock | [360 px](fresh-ui/068/part-3-360.png) | [390 px](fresh-ui/068/part-3-390.png) | [768 px](fresh-ui/068/part-3-768.png) | [1280 px](fresh-ui/068/part-3-1280.png) |
| New item · Photo and send | [360 px](fresh-ui/068/part-4-360.png) | [390 px](fresh-ui/068/part-4-390.png) | [768 px](fresh-ui/068/part-4-768.png) | [1280 px](fresh-ui/068/part-4-1280.png) |
| Submitted request | [360 px](fresh-ui/068/submitted-360.png) | [390 px](fresh-ui/068/submitted-390.png) | [768 px](fresh-ui/068/submitted-768.png) | [1280 px](fresh-ui/068/submitted-1280.png) |

Visual approval: pending with the owner
