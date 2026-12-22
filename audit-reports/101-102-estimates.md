# Estimates · 101 and 102 · Pages 1–15

## Back end

| Migration or table | Change |
|---|---|
| 20261222040000_est_pages.up.sql | Adds four project-scoped tables, navigation entries and two page flags. |
| 20261222040000_est_pages.down.sql | Reverses registration and removes the four new tables. Preserve commercial history before using it. |
| est_versions | Stores the preceding BOQ lines and selling total by estimate and revision. |
| est_sheets | Holds current measurements or bar marks and their WBS link. |
| est_sheet_history | Keeps each replaced set of lines for revision comparisons. |
| est_reviews | Records the five checks against the estimate version, assumptions, sensitivity, discount, bid amount and approval status. |
| est_documents | Uses existing settings for tender reference, three indirect percentages and dated GST code. Saves updated selling value in paise. |
| est_sections | Appends an identified client BOQ section on import. |
| est_items | Saves validated lines in thousandths and paise. |
| est_cost_allocations | Preserves existing allocation proportions on revision. |
| ui_work_items | Updates the estimate title and due date on edits. |
| ui_navigation_entries | Adds 12 destinations and shows the existing estimate list and creation entries. |
| core_feature_flags | Adds ff.est.p0902 for measurements and ff.est.p0903 for commercial review. Keeps ff.est.p0901 for the first six pages. |

The four new tables include company, project, creation, update, deletion and optimistic version fields. Specific columns are `estimate_id, revision, snapshot` on versions, `kind, code, title, wbs_id, lines` on sheets, `sheet_id, revision, lines` on sheet history and `estimate_id, estimate_version, checks, assumptions, sensitivity_milli, discount_milli, bid_paise, state` on reviews.

The five added permissions are `est.estimate.import` for estimators, `est.takeoff.view`, `est.bb.view` and `est.review.view` for EST, COMMGR, PM, PD and DIR, and `est.review.perform` for EST and COMMGR. Saving sheets requires the existing `est.estimate.edit`. Cost fields, markups, margins and bid calculations require `est.estimate.cost`. The final approval hook uses the existing workflow event.

All API paths below follow `/api/v1/est/`. Existing authentication, project membership, file permissions, workflow history and the audited store apply. Writes require idempotency keys. Preview requests validate without creating estimate lines.

| Method and path | Function |
|---|---|
| GET estimates | List and record details, version counts, project scope, statuses, priced and stale counts, permission-filtered money. |
| POST estimates | Create a dated project draft with an optional tender reference, indirects and GST. |
| GET estimates/:id/resources | Reuse the dashboard's allocation detail in the Sections tab. |
| GET taxes | Offer valid GST codes from the dated master for the project and basis date. |
| POST edit | Validate terms and version, save a snapshot and recalculate the draft. |
| POST submit | Require priced, current lines and start EST_ESTIMATE approval. |
| GET import | Load eligible projects and estimate choices with draft preference. |
| POST import | Check or append up to 500 lines. Reject duplicate codes, stale versions and locked estimates. |
| GET compare | Return current and prior versions with rate visibility checks. |
| GET resources | Roll up analysis inputs by resource and unit, including waste. |
| GET takeoffs | List take-off sheets and editable WBS choices. |
| GET takeoff | Resolve the chosen measurement sheet and file rights. |
| POST takeoff | Save a new or revised WBS measurement with unique marks. |
| GET bbs | List bar bending schedules. |
| GET bbs/sheet | Read the schedule with calculated lengths and weights. |
| POST bbs/sheet | Validate dimensions, count and allowance, recalculate each bar and preserve history. |
| GET bbs-summary | Group weights by diameter and total the grams. |
| GET mto-delta | Compare marks with the immediately preceding revision. |
| GET mto-explosion | Combine quantities by material and unit within each sheet and show previous and current needs. |
| GET review | Supply the checklist, assumptions, sensitivity and permitted price discrepancies. |
| POST review | Require est.review.perform and save a version-bound review. |
| GET bid-price | Read permitted figures and the commercial approval steps. |
| POST bid-price | Require a released estimate and all five checks, recalculate the bid and submit EST_BID through EST_COMMERCIAL. |

The existing workflow protocol handles reviewer decisions, returns, resubmission and final approval. A bid is a tender proposal. Its approval creates no payment or accounting transaction. The shared file service resolves drawings by WBS item through `est_wbs` and site evidence through `est_sheet` and accepts site photos through Scan · Photo and its offline queue.

### Server tests

- The route tests exercise successful and denied requests, invalid input, stale updates, duplicate retries, flag-off navigation and both demo projects. A project manager can read the checklist without ticking it or receiving protected rates.
- The approval test creates and revises a draft, imports a BOQ, returns and resubmits the estimate, obtains two approvals, checks the review, returns and resubmits the discounted bid and completes both commercial approvals.
- The sheet test checks invalid dimensions, repeated marks, version conflicts, another project's ID, revisions and proof permissions.

## Page review

The initial 360 px walk found three existing destinations. The other 12 paths had no registered page. The new screens keep the compact shell, the top camera and the five existing phone navigation positions.

| Page | Pattern | Initial gap and implemented change |
|---|---|---|
| 1 Estimates | List | The dashboard drill-down lacked a version panel. WorkList now shows project or tender, basis date, status and selling amount. DetailPanel offers versions and Open on desktop. |
| 2 Estimate | Record | The record lacked the required navigation. Added the step bar, two-column phone facts and six addressable tabs. |
| 3 New estimate | Form | The draft form lacked tender and pricing terms. Added a single phone column and dated GST choice. |
| 4 Import client BOQ | Form | Added paste and Excel input, server preview and Add. |
| 5 Version comparison | List | Added earlier-version selection, values and item changes. |
| 6 Resource summary | List | Added quantities and restricted amounts and allocation detail. |
| 7 Take-off sheets | List | Added project and WBS references and revision numbers. |
| 8 Take-off sheet | Record | Added Sheet and Drawing phone tabs, side-by-side desktop view and Photo. |
| 9 Bar bending schedules | List | Added versioned schedules and summary access. |
| 10 BBS editor | Form | Added desktop table with local scrolling, phone cards and an edit sheet with live lengths and kg. |
| 11 BBS summary | List | Added seven diameter rows with relative bars and a total. |
| 12 Revision delta | List | Added change chips and right-aligned quantities. |
| 13 Material requirement explosion | List | Added per-sheet material requirements with change filters. |
| 14 Estimate review | Record | Added five server checks, assumptions, sensitivity and unbalanced items. |
| 15 Bid price finalisation | Form | Added cost to bid breakdown, live discount preview, prominent total and approval steps. |

## Implementation files

Paths in each group are relative to the named directory.

### Server and data

- `migrations/20261222040000_est_pages.up.sql` adds the schema and registration described above.
- `migrations/20261222040000_est_pages.down.sql` reverses those changes.
- `src/shared/estPages.js` shares the route gates, bend calculations and bid preview.
- `src/server/modules/core/flags.js` declares page flag defaults.
- `src/server/modules/ui/navigation.js` supplies Telugu navigation labels.
- `scripts/permission-audit.mjs` checks the new registered endpoints.
- `seeds/demo/est.js` invokes the new data service for each project.
- `seeds/demo/estimate-pages.js` creates sample version history, measurements, bar marks and partial reviews.

Within `src/server/modules/est/`

- `index.js` registers tables, proof access and workflow resolvers.
- `routes.js` mounts the endpoints and validates creation terms.
- `home.js` extends existing list and record responses.
- `pages.js` checks scope, features and permissions before dispatch and replay.
- `documents.js` manages terms, imports, snapshots, resource totals and submission.
- `sheets.js` validates WBS sheets, records changes and calculates reports.
- `review.js` controls review rights, cost visibility, bid rules and approval transitions.

### Workspace

Within `src/client/modules/est/`

- `index.js` registers the new destinations.
- `Records.jsx` renders the header, facts, tabs and record actions.
- `EstimateList.jsx` manages searching, ordering, filtering, selection and paging.
- `EstimateForm.jsx` edits project and tender terms.
- `Pages.jsx` loads scoped server data for the 12 added pages.
- `common.jsx` shares formatting, safe retries, selectors and phone actions.
- `Import.jsx` steps through paste or file, validation and addition.
- `excel.js` reads bounded XLSX worksheet values without executing formulas.
- `Sheets.jsx` provides the take-off and BBS editors and photo viewer.
- `Reports.jsx` renders comparisons, resource and revision lists and diameter bars.
- `Review.jsx` provides the review checklist, sensitivity and bid form.
- `labels.js` adds Telugu terms for the new screens.
- `pages.css` defines responsive layout, local table scrolling and phone touch sizes.

### Checks and documentation

- `tests/est-routes.test.js` exercises both projects, permissions and the approval cycle.
- `tests/foundation-start.test.js` updates the migration and seed audit expectations.
- `e2e/est-pages.spec.js` exercises 15 pages, tab state, BOQ paste and Excel, photo upload, BBS edit, review and bid preview.
- `docs/erp/DB_CHANGES.md` records the migration and rollback implications.
- `docs/erp/FLAGS.md` documents the new switches.
- `docs/erp/PERMISSION_BASELINE.json` assigns the five new capabilities.
- `docs/erp/NAMES_MAP.md` maps paths to permission names.
- `docs/erp/CLS_FULLSTACK_STATUS.md` records the module and current database inventory.
- `audit-reports/101-102-estimates.md` records the review and verification.

## Check results

| Check | Result |
|---|---|
| npm run migrate and erp:db-check | 83 migration checksums, integrity, foreign keys and company audit chain verified |
| npm run erp:migration-check | 59 passed |
| npm run erp:db-lint | 207 tables checked |
| npm run erp:permission-audit | 601 method and path pairs, 34 roles and 133 permissions |
| npm run seed:demo twice | 61,202 writes including audit, then 0 |
| Estimates server tests | 8 passed, including the two-project dashboard regression suite |
| Lint, type check, production build, bundle budget | Passed |
| npm test, unit phase | 266 passed |
| Playwright, Estimates pages | 3 projects passed, including both phone widths and XL checks. No browser console errors on the final run. |
| Playwright, remaining cases outside the route suite | 114 passed, including compact layout and shared shell visuals |
| npm run erp:route-check | 225 passed |

The two broad browser runs divide the suite by the existing routes test title filter. They use isolated Express servers and copies of the seeded test database, sharing one application build. The dedicated Estimates run also rebuilt the app and seeded a fresh server with the repository fixtures for each browser project. It exercised Excel worksheet values, pasted lines, drawing and photo uploads, bar edits, discount calculation and restricted review access.

## Scope and owner review

- The two referenced design PNGs were absent from the supplied materials. The written requirements and the existing Workdesk components guided the layout.
- Excel import reads the first worksheet of an XLSX file up to 5 MB. Use code, description, unit, quantity and optional rate. The reader uses values and does not run spreadsheet formulas. Paste accepts tab-separated rows or simple comma-separated rows.
- Shared drawings are keyed by the selected WBS item. The test uses an illustrative slab plan. Site photos use the sheet ID and the shared offline file queue. Estimate edits and approval decisions require a connection.
- Bar calculations use centre-line lengths in mm and the entered hook allowance less bend deductions. Check the allowance against the project's detailing rules. The full item grid and cost build-up remain scheduled for Steps 09-07 and 09-08.
- For review, open Lakeview Residency and check EST-0012, its version comparison and Tower A sheet. Use the NH44-B draft EST-0015 to test import. Confirm the larger final bid amount, five checklist rows and phone action clearance.

## Screenshots

| Screen | 360 px | 390 px | 768 px | 1280 px |
|---|---|---|---|---|
| Estimates | [360](fresh-ui/09-est-pages/estimates-360.png) | [390](fresh-ui/09-est-pages/estimates-390.png) | [768](fresh-ui/09-est-pages/estimates-768.png) | [1280](fresh-ui/09-est-pages/estimates-1280.png) |
| Estimate | [360](fresh-ui/09-est-pages/estimate-360.png) | [390](fresh-ui/09-est-pages/estimate-390.png) | [768](fresh-ui/09-est-pages/estimate-768.png) | [1280](fresh-ui/09-est-pages/estimate-1280.png) |
| Estimate New | [360](fresh-ui/09-est-pages/estimate-new-360.png) | [390](fresh-ui/09-est-pages/estimate-new-390.png) | [768](fresh-ui/09-est-pages/estimate-new-768.png) | [1280](fresh-ui/09-est-pages/estimate-new-1280.png) |
| Import | [360](fresh-ui/09-est-pages/import-360.png) | [390](fresh-ui/09-est-pages/import-390.png) | [768](fresh-ui/09-est-pages/import-768.png) | [1280](fresh-ui/09-est-pages/import-1280.png) |
| Compare | [360](fresh-ui/09-est-pages/compare-360.png) | [390](fresh-ui/09-est-pages/compare-390.png) | [768](fresh-ui/09-est-pages/compare-768.png) | [1280](fresh-ui/09-est-pages/compare-1280.png) |
| Resources | [360](fresh-ui/09-est-pages/resources-360.png) | [390](fresh-ui/09-est-pages/resources-390.png) | [768](fresh-ui/09-est-pages/resources-768.png) | [1280](fresh-ui/09-est-pages/resources-1280.png) |
| Takeoffs | [360](fresh-ui/09-est-pages/takeoffs-360.png) | [390](fresh-ui/09-est-pages/takeoffs-390.png) | [768](fresh-ui/09-est-pages/takeoffs-768.png) | [1280](fresh-ui/09-est-pages/takeoffs-1280.png) |
| Takeoff | [360](fresh-ui/09-est-pages/takeoff-360.png) | [390](fresh-ui/09-est-pages/takeoff-390.png) | [768](fresh-ui/09-est-pages/takeoff-768.png) | [1280](fresh-ui/09-est-pages/takeoff-1280.png) |
| Drawing | [360](fresh-ui/09-est-pages/drawing-360.png) | [390](fresh-ui/09-est-pages/drawing-390.png) | [768](fresh-ui/09-est-pages/drawing-768.png) | [1280](fresh-ui/09-est-pages/drawing-1280.png) |
| BBS | [360](fresh-ui/09-est-pages/bbs-360.png) | [390](fresh-ui/09-est-pages/bbs-390.png) | [768](fresh-ui/09-est-pages/bbs-768.png) | [1280](fresh-ui/09-est-pages/bbs-1280.png) |
| BBS Sheet | [360](fresh-ui/09-est-pages/bbs-sheet-360.png) | [390](fresh-ui/09-est-pages/bbs-sheet-390.png) | [768](fresh-ui/09-est-pages/bbs-sheet-768.png) | [1280](fresh-ui/09-est-pages/bbs-sheet-1280.png) |
| Edit Bar | [360](fresh-ui/09-est-pages/edit-bar-360.png) | [390](fresh-ui/09-est-pages/edit-bar-390.png) | [768](fresh-ui/09-est-pages/edit-bar-768.png) | [1280](fresh-ui/09-est-pages/edit-bar-1280.png) |
| BBS Summary | [360](fresh-ui/09-est-pages/bbs-summary-360.png) | [390](fresh-ui/09-est-pages/bbs-summary-390.png) | [768](fresh-ui/09-est-pages/bbs-summary-768.png) | [1280](fresh-ui/09-est-pages/bbs-summary-1280.png) |
| MTO Delta | [360](fresh-ui/09-est-pages/mto-delta-360.png) | [390](fresh-ui/09-est-pages/mto-delta-390.png) | [768](fresh-ui/09-est-pages/mto-delta-768.png) | [1280](fresh-ui/09-est-pages/mto-delta-1280.png) |
| MTO Explosion | [360](fresh-ui/09-est-pages/mto-explosion-360.png) | [390](fresh-ui/09-est-pages/mto-explosion-390.png) | [768](fresh-ui/09-est-pages/mto-explosion-768.png) | [1280](fresh-ui/09-est-pages/mto-explosion-1280.png) |
| Review | [360](fresh-ui/09-est-pages/review-360.png) | [390](fresh-ui/09-est-pages/review-390.png) | [768](fresh-ui/09-est-pages/review-768.png) | [1280](fresh-ui/09-est-pages/review-1280.png) |
| Bid Price | [360](fresh-ui/09-est-pages/bid-price-360.png) | [390](fresh-ui/09-est-pages/bid-price-390.png) | [768](fresh-ui/09-est-pages/bid-price-768.png) | [1280](fresh-ui/09-est-pages/bid-price-1280.png) |

Visual approval: pending with the owner
