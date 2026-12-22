# Estimates 103 · Rate analysis in Item Master

## Back end

| Migration or table | Change |
|---|---|
| 20261222050000_mdm_rates.up.sql | Creates edition and item storage, inserts flag defaults and three new navigation entries, and promotes the two existing links. |
| 20261222050000_mdm_rates.down.sql | Restores the old menu entries and removes the new defaults, routes and tables. Preserve edition history and workflow evidence before rollback. |
| ra_sor_books | Stores authority_id, discipline, book_kind, code, state_code, region_label, year_label, effective_from, effective_to and workflow state. Editions are unique per company, project, authority, code and edition label. |
| ra_sor_items | Stores book_id, chapter_id, level, code, full_description, unit and rate_paise. Item codes are unique within an edition. |
| core_feature_flags | Adds ff.mdm.p0606 for schedules, analyses and impact in development, test and demo. |
| ui_navigation_entries | Places Rate analyses and Rate library under Estimation. The schedule, record and impact destinations open from that workspace. |
| est_documents and est_resources | Reuses analysis versions, basis, region, scope, resource quantities, wastage, direct costs and add-ons. |
| mdm_catalog | Reads the dated approved resource prices and compares them with saved analysis inputs. |
| est_sections and est_items | Reads linked quantities and line markups to evaluate open estimates. |

Both new tables carry project, company, audit, soft deletion and optimistic version fields. User-created schedules start the existing two-step EST_COMMERCIAL approval chain as MDM_SOR. Approval decisions update the stored state and use the standard final approval event. The demo service imports illustrative published reference schedules. The preview makes no changes to estimates or library prices and creates no accounting entries.

### API and access

The following routes are under `/api/v1/mdm/`.

| Method and path | Result |
|---|---|
| GET rate-analyses | Project and scope filters, status words and counts, version, current flags, unit rate and selectable resource references. |
| GET rate-analyses/:id | Scoped analysis detail with resources and the four cost shares where permitted. |
| POST rate-analyses/impact | Read-only scenario using projectId, item, date and newRate in rupees or newRatePaise in paise. Returns old and new unit rates, difference, percentage, direction and permitted open-estimate changes. |
| GET sor/books | Schedule authorities, editions, dates, statuses, item counts and permitted projects. |
| GET sor/books/:id/items | Edition details and item rows searchable by code, description and chapter. |
| POST sor/books | Validates a new edition and its items, records audited rows and submits for review. Requires an idempotency key. |
| GET pages/rates | Existing resource library list. Its existing record, file and write routes are unchanged. |

The four pages require `mdm.analyse.view` and `ff.mdm.p0606` with the existing catalogue and rate registers. The library keeps its original `ff.mdm.p0603` switch. The new `mdm.analyse.edit` grants EST and MDSTEW permission to submit editions. Direct cost, add-ons and group amounts require `est.estimate.cost`. Estimate impact requires both that permission and `est.estimate.view`.

### Server verification

- The real HTTP tests in `tests/mdm-rates.test.js` passed all three cases. They cover both projects, all six endpoints, the existing library, denied users, cross-project IDs, invalid filters and dates, returned data fields, newer releases, stale input rates and cost masking.
- A ₹100/m³ rise in the sample M30 input sends RA-0231 from ₹6,768.25 to ₹6,886.57 after 2% wastage and 16% add-ons. The test verifies the ₹118.32 difference and rolls it through 18,640 m³, the line markup and estimate indirects. The original data is read back unchanged. A lower mason rate affects three analyses and the NH-44 excavator case affects three more in its own project. Raising the excavator rate by ₹60 changes EST-0014 by ₹60 and EST-0015 by ₹360 for a total of ₹420. The first full run exposed a dependency on random ID order. Results now sort by document number and the test checks both estimates and their combined change.
- The schedule test checks search, date ranges, duplicate lines, retry safety, flag revocation and two independent commercial approvals. Reusing the original request key after disabling the feature is rejected.

## Screen review

At 360 px the previous list was an estimate drill-down with New estimate and no scope filter. The resource library had no cross-page navigation. Schedule, individual analysis and impact URLs returned the unavailable page. The revised workspace uses one row of four links across all five destinations. The record highlights Rate analyses. Phone navigation, the larger centre Chat button and the camera position are unchanged.

| Screen | Pattern | What to check |
|---|---|---|
| Rate analyses | List | Scope selector, five filter chips, right-hand rate on each card and a desktop preview with four cost bars. |
| Rate analysis | Record | Version and status, three-step progress, two facts per phone row and the underlying resources. |
| Schedule of rates | List and form | Book cards, search, New edition from a blank or existing book and Submit for approval. |
| Rate change impact | Form and results list | Up or Down with both rate amounts and percentage. Changing an input clears the previous scenario. |
| Rate library | Existing list | Shared tabs above the Item Master library. The separate Estimates feed is labelled Rate sources when both links are available. |

## Implementation files

### Server, database and demo

- `migrations/20261222050000_mdm_rates.up.sql` adds the registration and schema.
- `migrations/20261222050000_mdm_rates.down.sql` reverses those additions.
- `src/server/modules/mdm/index.js` registers both tables.
- `src/server/modules/mdm/routes.js` mounts the six scoped methods and checks access before replay.
- `src/server/modules/mdm/rates.js` computes freshness, breakdowns and price impacts using saved quantities and integer paise.
- `src/server/modules/mdm/schedules.js` implements edition validation, item search, submission and the decision handler.
- `src/server/modules/mdm/service.js` registers the schedule approval resolver.
- `src/server/modules/core/flags.js` registers the rate-analysis switch.
- `src/server/modules/ui/navigation.js` checks dependencies, distinguishes the two library links and supplies Telugu menu labels.
- `seeds/demo/est.js` supplies work-item, basis and scope examples and invokes the edition seed.
- `seeds/demo/rate-editions.js` creates three published training books and six priced items per project.

### Client

- `src/client/modules/mdm/index.js` registers the four routes and uses the tab wrapper on the library.
- `src/client/modules/mdm/ratePaths.js` defines the existing URL destinations and tab order.
- `src/client/modules/mdm/RatePages.jsx` provides tabs, list, detail, record facts, loading and retry views.
- `src/client/modules/mdm/Impact.jsx` collects the scenario and displays server results.
- `src/client/modules/mdm/Schedules.jsx` renders editions, item search and submission.
- `src/client/modules/mdm/rateText.js` provides Telugu terms and existing translation fallbacks.
- `src/client/modules/mdm/rates.css` sets compact responsive layout and touch sizing.
- `src/client/platform/shell/AppShell.jsx` resolves the overlapping shortcut to the Item Master page. The Estimates index remains unchanged.
- `src/client/platform/workdesk/WorkList.jsx` accepts an optional filtered list, chip set and project summary while keeping the original defaults.

### Verification and documentation

- `tests/mdm-rates.test.js` covers access, arithmetic, search and approvals.
- `tests/foundation-start.test.js` checks the migration count, flag and demo audit totals.
- `e2e/est-rate-pages.spec.js` tests tabs, filters, both impact directions, book search, submission, restricted access and responsive layout.
- `e2e/est-home.spec.js` opens the new detail panel on desktop and still checks all six resources.
- `docs/erp/PERMISSION_BASELINE.json` assigns edition submission rights.
- `docs/erp/FLAGS.md` documents the new feature switch.
- `docs/erp/NAMES_MAP.md` maps the five destinations and permission names.
- `docs/erp/DB_CHANGES.md` records the migration and rollback.
- `docs/erp/CLS_FULLSTACK_STATUS.md` updates the inventory.
- `audit-reports/103-rate-analysis.md` records this verification and the screenshot index.

## Checks

| Check | Result |
|---|---|
| npm run migrate and erp:db-check | 84 migrations, checksums, integrity, foreign keys and audit chain verified |
| npm run seed:demo twice | 61,259 rows written including audit, then 0 |
| npm run erp:migration-check | 59 passed |
| npm run erp:db-lint | 209 tables checked |
| npm run erp:permission-audit | 607 method and path pairs, 34 roles and 134 permissions |
| npm run lint and npm run typecheck | Passed |
| Production build and bundle budget | Passed |
| npm test, unit suite | 269 passed on the final full run |
| Dedicated Playwright rate pages | Passed on mobile, tablet and desktop. Includes 360, 390, 768 and 1280 px at standard and XL text, touch sizes, clipping and console checks. |
| Browser tests outside the route suite | 114 passed, including compact layout and shell visuals |
| npm run erp:route-check | 228 passed across the three browser projects |

The wider browser checks split the tests by the existing routes title filter. The two runs use isolated copies of the seeded database with the production assets and real Express services. The dedicated rate-page test builds fresh assets and uses the repository's original server fixtures. No API responses are mocked.

## Scope and review

- The two referenced design PNGs were absent from the attachment and workspace, so the review uses the written specification, existing Workdesk patterns and actual browser captures.
- The existing catalogues and analyses remain the source of prices. The impact selector offers linked approved inputs. A manual quotation without a catalogue reference has no library price to replace.
- Rate impact isolates one input and holds other resources and existing estimate revision differences constant. Changes use the recorded wastage, analysis additions, line markup and estimate indirects. Costs appear only for authorized roles.
- The schedules for CPWD, state PWD and client work are illustrative demo data for Lakeview Residency and NH-44 Bridge Package. They are not official published tariffs. The new-edition form supports up to 500 items per submission.
- For visual review, check the four group bars on Lakeview RA-0231 and the mobile unit rates. In Impact select MASON and change ₹950 to ₹1,000. The result shows three analyses and a ₹1,31,008.74 increase on EST-0012. The later full analysis builder, Own rates and Overheads and profit tabs remain outside prompt 103.

## Screenshots

| View | 360 px | 390 px | 768 px | 1280 px |
|---|---|---|---|---|
| Rate analyses | [360](fresh-ui/09-rates/analyses-360.png) | [390](fresh-ui/09-rates/analyses-390.png) | [768](fresh-ui/09-rates/analyses-768.png) | [1280](fresh-ui/09-rates/analyses-1280.png) |
| Rate analysis | [360](fresh-ui/09-rates/analysis-360.png) | [390](fresh-ui/09-rates/analysis-390.png) | [768](fresh-ui/09-rates/analysis-768.png) | [1280](fresh-ui/09-rates/analysis-1280.png) |
| NH-44 Bridge | [360](fresh-ui/09-rates/bridge-360.png) | [390](fresh-ui/09-rates/bridge-390.png) | [768](fresh-ui/09-rates/bridge-768.png) | [1280](fresh-ui/09-rates/bridge-1280.png) |
| Rate library | [360](fresh-ui/09-rates/library-360.png) | [390](fresh-ui/09-rates/library-390.png) | [768](fresh-ui/09-rates/library-768.png) | [1280](fresh-ui/09-rates/library-1280.png) |
| Schedule editions | [360](fresh-ui/09-rates/editions-360.png) | [390](fresh-ui/09-rates/editions-390.png) | [768](fresh-ui/09-rates/editions-768.png) | [1280](fresh-ui/09-rates/editions-1280.png) |
| Item search | [360](fresh-ui/09-rates/items-360.png) | [390](fresh-ui/09-rates/items-390.png) | [768](fresh-ui/09-rates/items-768.png) | [1280](fresh-ui/09-rates/items-1280.png) |
| New edition | [360](fresh-ui/09-rates/new-edition-360.png) | [390](fresh-ui/09-rates/new-edition-390.png) | [768](fresh-ui/09-rates/new-edition-768.png) | [1280](fresh-ui/09-rates/new-edition-1280.png) |
| Rate change input | [360](fresh-ui/09-rates/impact-360.png) | [390](fresh-ui/09-rates/impact-390.png) | [768](fresh-ui/09-rates/impact-768.png) | [1280](fresh-ui/09-rates/impact-1280.png) |
| Impact results | [360](fresh-ui/09-rates/changes-360.png) | [390](fresh-ui/09-rates/changes-390.png) | [768](fresh-ui/09-rates/changes-768.png) | [1280](fresh-ui/09-rates/changes-1280.png) |

Visual approval: approved by the owner
