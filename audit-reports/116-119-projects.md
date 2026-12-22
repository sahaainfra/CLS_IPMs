# Projects 116–119

## Back end

The migration pair `20261222100500_proj_contracts.up.sql` and `20261222100500_proj_contracts.down.sql` adds the following tables. The down script restores the earlier navigation and feature defaults and retains business data.

| Table | Purpose |
| --- | --- |
| proj_contracts | One contract per company and project. Includes LOA, agreement, rule, dates, team, type, lifecycle, approval, original value and terms. Percentages use basis points. |
| proj_milestones | Extends the existing milestone record with actual date, contract and payment flags, basis, offset, planned value and withholding. |
| proj_guarantees | Bank, guarantee number, amount in paise and expiry. |
| proj_defects | Duration and release by part, from completion or handover. |
| proj_payment_parts | Billing basis, value in paise and optional template by part. |
| proj_payment_stages | Stage code, name, weight, WBS and proof by part. |
| proj_geofences | Pin in integer microdegrees and site radius in metres. |
| proj_contract_versions | Identifies which BOQ versions contain the itemised contract quantities. |
| proj_clauses | Clause title, reference and text attached to the project's baseline pack. |
| proj_amendments | Ordered before and after values, reason, checklist, review status and approver. |
| proj_eot | Requested and granted days, dates, cause, approval, files and resulting completion. |

The migration pair `20261222103100_proj_opening_advances.up.sql` and `20261222103100_proj_opening_advances.down.sql` adds `bill_advances` for received instalments, recovered amounts and approval references. The down script retains the financial records. The service in `advances.js` includes opening receipts in contract activation review. The final approval hook emits `proj.advance.received` and `proj.advance.recovered` into the Accounts queue. The project summary returns the outstanding balance in paise.

The project code is the public ID. Existing proj_projects holds start, scheduled finish and sale value. proj_records remains the issue, layer, milestone, award, version and pack register. Both issue and layer writes use the existing versioned editor service. The existing typed WBS, BOQ and location tables hold the new quantities and rates. No legacy contract amendment table or existing EOT requests were present in the source database.

| API under /api/v1/proj | Behaviour |
| --- | --- |
| GET /issues | Scoped issue log. |
| GET, POST /issue | Read, create, edit, submit, review or close an issue. |
| GET /map | Site pins and approved visible overlays. |
| GET /strip-chart | Chainage intervals, labels and progress. |
| GET, POST /gis-config | Read and maintain layer settings through approvals. |
| GET /project-360 | Work, locations, people, open issues and overdue milestones. |
| GET /portfolio | Project comparisons within the signed-in user's scope. |
| GET /home | Setup to finish count from the contract checklist. |
| GET /project | Summary list and setup filter. |
| GET /project-options | Approved partners, users, branches, templates, dated GST rates and checklists. |
| GET /award-candidates | Approved tender awards visible to the creator. |
| GET /project-prefill | Award reference, value and name by tenderId. |
| POST /setup-check | Validate wizard input before the final review. |
| POST /projects | Create a draft, provision its site and WBS, optionally request activation. Preserves the original flat payload. |
| GET /projects/:id | Contract, key dates, team, defects, milestones, linked versions, permissions and approval history. |
| PATCH /projects/:id | Edit a maker's versioned draft and optionally submit. |
| GET /projects/:id/setup-check | Missing items, blockers and setup percentage. |
| POST /projects/:id/milestones | Add a planned milestone with value and withholding. |
| PATCH /projects/:id/milestones/:code | Record actual achievement. |
| POST /versions/import | Preview or commit a CONTRACT version against typed WBS codes. |
| POST /baseline-packs | Store matching clauses under baseline creation permission. |
| POST /projects/:id/amend | Submit changes with a reason of at least five characters. An EOT prefix routes the request to the extension register. |
| GET /projects/:id/eot | Return scoped extensions and status. |
| POST /projects/:id/eot | Calculate additional days and request PM and PD approval. |
| GET /projects/:id/history | Return ordered changes, requester, review notes, current step and approver. |
| POST /projects/:id/transitions | Validate the checklist and request a permissible lifecycle move. |
| GET /projects/:id/print | Return letterhead, contract facts and workflow sign-off for the print kit. |

`routes.js`, `contracts.js` and `setup.js` handle access, replay receipts, validation, service writes and reads. `amendments.js` applies approved changes via the existing workflow event hook. `provision.js` registers the file resolver, approvals and issue and layer writers. `index.js` declares module tables. `service.js`, `reads.js`, `coordination.js` and `home.js` extend the existing editors, boards and dashboard. All writes share the company's audit and numbering services.

`ff.proj.field` controls the seven pages. `ff.proj.p1001` controls contract setup and the record under the existing Projects gate. The wizard uses `proj.project.create`. The new `proj.project.amend` and `proj.project.transition` permissions separate changes and stage moves. The project controls and planning roles use `proj.coordination.create` for issues and layers. The files API uses entity type `proj_projects`, purpose `OTHER` and kind `AGREEMENT`.

Activation and commercial changes use STANDARD_PROJECT, including its Finance review and amount threshold. EOT and lifecycle moves use STANDARD_PROJECT_NO_MONEY. The existing PROJ_CHANGE is reserved for the original change register. Contract changes use PROJ_CONTRACT_CHANGE. No cash transaction is posted by approving a schedule or changing the sale value.

## Server tests

| Test file | Coverage |
| --- | --- |
| tests/foundation-start.test.js | Fresh migration, rollback, health and replay at 90 migrations. |
| tests/foundation-files.test.js | JPEG upload and signed agreement linked to the permitted project. |
| tests/demo-two-projects.test.js | Approved contracts, clause round trip, milestone and payment figures, advances, posting queue, six WBS mappings, second run with zero changes. |
| tests/proj-routes.test.js | Registry reads and role denials, cross-project scope, issue and layer writes, site pins, milestone actuals, import and baseline validation. |
| tests/proj-home.test.js | Dashboard and work-list counts with the added setup filter. |
| tests/proj-setup-wizard.test.js | Appointed date, period and GST maths, guarantee warning, clause conversion, draft, approval checklist, validation and replay. |
| tests/proj-contract-summary.test.js | Dates, DLP, balances, print sign-off, permission checks, returned and resubmitted EOT, PM and PD approvals, approved value and retention history. |
| tests/posting-queue.test.js | Scoped queue access and one posting per money event. |

## Demo import

`seeds/demo/two-projects.js` invokes `proj-setup.js` after the project and estimate rows. `proj.js` routes progress approvals directly through the protocol so PM approval remains available after the wizard permission change.

- Added four approved partner master rows, two approved contracts in Execution, 42 baseline clauses, five defect periods, two guarantee obligations, two billing parts, six payment stages and two site geofences.
- Reused four prior milestone records and created 13 more for 17 setup milestones. The four existing support milestones remain. Fortnightly entries are separate from monthly headline counts.
- Added two issues, four layers, two itemised contract versions and six priced lines with site and WBS mappings. NH44-B.03 was already in use. The service updated that section in place to match the requested Foundations reference.
- Setup is 100% for Lakeview and 92% for NH-44. The missing consultant geofence counts towards setup. Early expiry of the performance guarantee is a warning. The contract's existing expiry is 92 days before completion.
- M-04 was 20 days late. Its withholding is ₹86,00,000.00. The seed logs certified bills, collections, retained amounts, payments and the deduction as skipped for Steps 22/23. The billing and finance ledgers are unavailable.
- Three mobilisation receipts and two recoveries created five waiting Accounts entries. Lakeview received ₹7.40 crore and recovered ₹5.15 crore, leaving ₹2.25 crore. NH-44 received ₹8.60 crore and recovered ₹2.92 crore, leaving ₹5.68 crore. The brief gives cumulative recoveries. The import uses the example reporting date of 18 December 2026 and applies recoveries to the earliest receipt first. These dates represent balances as of that day.
- Due-in-90-days uses calendar days from the server date. On 18 December 2026, 31 March 2027 falls 103 days away. The next NH-44 payment milestone therefore enters the window on 31 December 2026.

## Screens

No versions of pages 25–31 existed to examine at 360 px before this change. The named design ZIP was unavailable. Review used the existing Projects screens, the written examples and live browser captures. The issue log uses the list pattern. Issue uses a record with a form. Layers and Overlays uses settings. Project Map, Chainage Progress, Project 360 and Portfolio use boards. Long partner names wrap under the selection. The map uses an offline site-radius diagram with a pin link to OpenStreetMap.

| File | Change |
| --- | --- |
| src/shared/projectPages.js | Seven routes, permissions and Telugu names. The existing index maps these into the client registry. |
| Workspace.jsx | Issue list and record, layer settings, setup and contract navigation. |
| Editor.jsx | Issue ownership and layer settings form. |
| Field.jsx | Offline site boundary diagram with an external map link, chainage board, Project 360 record and portfolio board. |
| Wizard.jsx | Six steps, browser draft, award prefill, dates, milestones, team, checks and submission. |
| Inputs.jsx | Reusable fields, term groups, staged billing, points and amounts. |
| contractTerms.js | Clause round trip, LOA, periods, Indian money calculation, warnings and timeline. |
| Summary.jsx | Lifecycle, contract facts, terms, timeline, summary tabs, history, amendments, EOT and printable PDF. |
| home/homeConfig.js | Setup to finish tile. |
| projects.css | Compact controls, touch sizes, tab overflow and phone actions. |
| labels.js | Telugu translations. |
| platform/workdesk/RecordFiles.jsx | Use the agreement purpose and label when capturing signed pages. |

## Registry, documentation and browser checks

| File | Change |
| --- | --- |
| src/server/modules/core/flags.js | Register the field and contract gates. |
| docs/erp/DB_CHANGES.md | Record both additive migrations and their rollback behaviour. |
| docs/erp/FLAGS.md | Document field pages and contract access. |
| docs/erp/NAMES_MAP.md | Map projects, contracts and review document names. |
| docs/erp/PERMISSION_BASELINE.json | Document amendment and transition access. |
| e2e/proj-pages.spec.js | Open the seven new pages in both project scopes. |
| e2e/proj-home.spec.js | Check the new setup tile and current project navigation. |
| e2e/proj-setup.spec.js | Walk six steps, reload, save and edit a draft, submit it, prefill from an approved award and check hidden navigation. |
| e2e/proj-contract.spec.js | Read both contracts and balances, check permission visibility, download, open change preview and submit an extension. |
| e2e/proj-review.js | Centre the Money tab balances in the phone captures. |
| scripts/frame-smoke.mjs | Exercise favourites with the registered /proj/projects address. |

## Verification

| Check | Result |
| --- | --- |
| npm run migrate | Applied 90 migrations on a fresh, isolated SQLite database. Foreign key check returned no violations. Integrity check returned OK. |
| npm run seed:demo twice | 63,367 changes including audit on the first run and 0 on the second run. |
| npm run erp:migration-check | 60/60 passed after accounting for the 11 additional audit records from advances and their postings. |
| Node demo, posting queue, Projects routes and contract regression tests | 21/21 passed. This run overlaps with the Projects suite. |
| npm run erp:db-lint | Passed for 227 tables. |
| npm run erp:permission-audit | Passed with 720 registered method and path pairs, 34 roles and 147 permissions. |
| npm run typecheck, npm run lint, npm run build | Passed. |
| npm run erp:bundle-budget | All 70 measured assets passed. |
| node scripts/fullstack_smoke.mjs | All four scenarios and audit chains passed. The old /projects address in the favourites test returned 403. Both users passed GET, PUT, POST and DELETE with the registered path. |
| npm test | The full Node phase passed 293 of 294 tests on the first run. One test assumed the first site had the layer's geofence. Matching by site ID fixed it. All 13 Projects server tests then passed, including that case. Browser suites ran separately. |
| npm run erp:route-check, Projects specs | 18/18 passed on mobile, tablet and desktop, covering the dashboard, pages 1–31, setup and the contract record. |
| Playwright setup and contract captures | 6/6 passed, including the award approval and prefill path. The additional contract run with the advance balances passed 3/3 and a mobile recapture passed. |
| Playwright compact-layout and shell-visual | 6/6 passed. |
| Running demo | Home returned HTTP 200 and health returned OK with 90 migrations. Signed-in reads verified both approved contracts, their setup percentages and their outstanding advances. |

The browser runs used the repository's real server fixtures with isolated output directories and longer startup timeouts. Browser coverage was scoped to Projects and the shared shell. The checks cover 360, 390, 768 and 1280 px, normal and XL text, horizontal overflow, 44 px targets and browser errors. The review gallery contains 68 images with verified dimensions. Browser automation decoded all 68 and verified navigation at 390 px.

## Screen review

| Screen | Small phone | Phone | Tablet | Desktop |
| --- | --- | --- | --- | --- |
| Issue log | [360](fresh-ui/11-proj/116-issues-360.png) | [390](fresh-ui/11-proj/116-issues-390.png) | [768](fresh-ui/11-proj/116-issues-768.png) | [1280](fresh-ui/11-proj/116-issues-1280.png) |
| Issue | [360](fresh-ui/11-proj/116-issue-360.png) | [390](fresh-ui/11-proj/116-issue-390.png) | [768](fresh-ui/11-proj/116-issue-768.png) | [1280](fresh-ui/11-proj/116-issue-1280.png) |
| Project map | [360](fresh-ui/11-proj/116-map-360.png) | [390](fresh-ui/11-proj/116-map-390.png) | [768](fresh-ui/11-proj/116-map-768.png) | [1280](fresh-ui/11-proj/116-map-1280.png) |
| Chainage progress | [360](fresh-ui/11-proj/116-strip-chart-360.png) | [390](fresh-ui/11-proj/116-strip-chart-390.png) | [768](fresh-ui/11-proj/116-strip-chart-768.png) | [1280](fresh-ui/11-proj/116-strip-chart-1280.png) |
| Layers and overlays | [360](fresh-ui/11-proj/116-gis-config-360.png) | [390](fresh-ui/11-proj/116-gis-config-390.png) | [768](fresh-ui/11-proj/116-gis-config-768.png) | [1280](fresh-ui/11-proj/116-gis-config-1280.png) |
| Project 360 | [360](fresh-ui/11-proj/116-project-360-360.png) | [390](fresh-ui/11-proj/116-project-360-390.png) | [768](fresh-ui/11-proj/116-project-360-768.png) | [1280](fresh-ui/11-proj/116-project-360-1280.png) |
| Portfolio | [360](fresh-ui/11-proj/116-portfolio-360.png) | [390](fresh-ui/11-proj/116-portfolio-390.png) | [768](fresh-ui/11-proj/116-portfolio-768.png) | [1280](fresh-ui/11-proj/116-portfolio-1280.png) |
| Setup 1 · Project | [360](fresh-ui/11-proj/118-step-1-360.png) | [390](fresh-ui/11-proj/118-step-1-390.png) | [768](fresh-ui/11-proj/118-step-1-768.png) | [1280](fresh-ui/11-proj/118-step-1-1280.png) |
| Setup 2 · Contract | [360](fresh-ui/11-proj/118-step-2-360.png) | [390](fresh-ui/11-proj/118-step-2-390.png) | [768](fresh-ui/11-proj/118-step-2-768.png) | [1280](fresh-ui/11-proj/118-step-2-1280.png) |
| Setup 3 · Payment terms | [360](fresh-ui/11-proj/118-step-3-360.png) | [390](fresh-ui/11-proj/118-step-3-390.png) | [768](fresh-ui/11-proj/118-step-3-768.png) | [1280](fresh-ui/11-proj/118-step-3-1280.png) |
| Setup 4 · Milestones | [360](fresh-ui/11-proj/118-step-4-360.png) | [390](fresh-ui/11-proj/118-step-4-390.png) | [768](fresh-ui/11-proj/118-step-4-768.png) | [1280](fresh-ui/11-proj/118-step-4-1280.png) |
| Setup 5 · Sites and team | [360](fresh-ui/11-proj/118-step-5-360.png) | [390](fresh-ui/11-proj/118-step-5-390.png) | [768](fresh-ui/11-proj/118-step-5-768.png) | [1280](fresh-ui/11-proj/118-step-5-1280.png) |
| Setup 6 · Check and send | [360](fresh-ui/11-proj/118-step-6-360.png) | [390](fresh-ui/11-proj/118-step-6-390.png) | [768](fresh-ui/11-proj/118-step-6-768.png) | [1280](fresh-ui/11-proj/118-step-6-1280.png) |
| Contract summary | [360](fresh-ui/11-proj/119-contract-360.png) | [390](fresh-ui/11-proj/119-contract-390.png) | [768](fresh-ui/11-proj/119-contract-768.png) | [1280](fresh-ui/11-proj/119-contract-1280.png) |
| Change contract | [360](fresh-ui/11-proj/119-change-360.png) | [390](fresh-ui/11-proj/119-change-390.png) | [768](fresh-ui/11-proj/119-change-768.png) | [1280](fresh-ui/11-proj/119-change-1280.png) |
| Extension history | [360](fresh-ui/11-proj/119-history-360.png) | [390](fresh-ui/11-proj/119-history-390.png) | [768](fresh-ui/11-proj/119-history-768.png) | [1280](fresh-ui/11-proj/119-history-1280.png) |
| Advance to recover | [360](fresh-ui/11-proj/119-money-360.png) | [390](fresh-ui/11-proj/119-money-390.png) | [768](fresh-ui/11-proj/119-money-768.png) | [1280](fresh-ui/11-proj/119-money-1280.png) |

Visual approval: pending with the owner
