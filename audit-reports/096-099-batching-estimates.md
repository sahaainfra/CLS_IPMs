# Batching Plant and Estimates · 096–099

## Server changes and tests

All API paths below have the `/api/v1` prefix. GETs are scoped by company, permission and project. Writes use the authenticated actor, idempotency key and audit chain. The database stores currency in paise and measured quantities in thousandths.

| Server change | Migration | Route | Verification | Result |
| --- | --- | --- | --- | --- |
| Plant and site links, generator rating and load in rmc_plant_settings | 20261222010500 | GET /rmc/power-staff | rmc-power | PASS |
| Site electricity, meter kind, meter value, changes and photo in hse_esg_readings | 20261222010500 | GET and POST /hse/esg/readings | rmc-power and rmc-power-staff | PASS |
| Dated staff posting in hr_employee_plants | 20261222010500 | GET /rmc/plants/:id/staff | rmc-power | PASS |
| Scoped operating hours in rmc_machine_hours, including pumps by pour | 20261222010500 | GET /rmc/reports/pumps and /grid | rmc-reports | PASS |
| Snapshot, reopen reason and source costs in rmc_cost_periods and rmc_cost_lines | 20261222010500 | GET /rmc/cost-periods and /lines, POST /collect, /lines, /close and /reopen | rmc-power | PASS |
| Per-grade material, power, staff, machines and other costs | 20261222010500 | GET /rmc/cost-report?plantId=…&month=… | rmc-power and rmc-pages | PASS |
| PLANT provenance in est_rate_sources for dated mdm_catalog prices | 20261222010500 | POST /rmc/cost-report/send-to-library and GET /est/rates | rmc-power and rmc-power-staff | PASS |
| Existing request and ticket equipment_id, vehicle choices and pour assignments | 20261221120000 | POST /rmc/requisitions, /rmc/requisitions/:id/schedule and /rmc/delivery-tickets | rmc-routes and HTTP walkthrough | PASS |
| Existing delivery events, photo attachments and server trip calculation | 20261221120000 | POST /rmc/tickets/:id/events and /receive, GET /rmc/reports/mixer-trips | rmc-routes and rmc-delivery | PASS |
| Existing plant and batch attribution on inv_issues | 20261221171700 | GET /rmc/consumption | rmc-reconcile | PASS |
| Report navigation, permission-filtered catalogue and previews | 20261222010600 | GET /rmc/reports and /rmc/reports/:key | rmc-reports, 16 datasets | PASS |
| bplant in core_signoff_chains with sign-off and download history in core_report_signoffs | 20261222010600 | GET /workflow/protocol/signoff, POST /core/report-signoffs, GET /core/report-downloads | rmc-reports and HTTP walkthrough | PASS |
| Estimate, BOQ and analysis headers in est_documents, including the commercial approval chain | 20261222010700 | GET /est/register | demo-two-projects and HTTP walkthrough | PASS |
| Resources in est_resources, ordered sections in est_sections, BOQ lines in est_items and machine changes in est_rate_reviews | 20261222010700 | GET /est/register and /est/rates | demo-two-projects | PASS |

### Report coverage

| Group | Report keys | Source and checks |
| --- | --- | --- |
| Requests and production | requests, production, batches | Workflow and pour links, approved batch quantities and material weights. Production and register agree at 412 m³ across 60 batches. |
| Delivery | tickets, received, rejected | Seven tickets, five with departure events. Receipt and rejection tests create actual site decisions, proofs and a rejection reason. |
| Transit mixers and pumps | trips, pumps | Five recorded trips with 35 m³ dispatched. No turn estimate is made for an incomplete trip. The pumps total 11.4 hours. |
| Materials | weights, reconciliation, scales | Batch weights and day subtotals, store issues and calibration dates. The cement difference across both plants is +3,774.5 kg. |
| Power and staff | meters, grid, staff | Meter and generator data give 564 kWh, or 1.369 kWh/m³ for December. Six plant postings include payroll and fallback labour costs. |
| Cost | cost, close | Per-grade components and monthly close status. December is open with two unpriced batches. November is closed. |

Each pack member uses the same signed generator as an individual file. The server checks a digest and the row count again before logging a download. A single eligible approved document uses real workflow history. Aggregate signatures have empty names and the designations Batching Plant In-charge, Plant Manager and Director. Received-at-site files embed the authorised ticket and pour thumbnails.

## Estimate and rate data

| Project | Visible record | Evidence |
| --- | --- | --- |
| LVR-A | EST-0012 v3 · Lakshmi K · 20 Dec | Awaiting Commercial Manager. Five sections and 412 items. Selling price ₹147.85 Cr. Item 03.04 uses 18,640 m³ at a client rate of ₹7,100 and 14% markup on RA-0231. |
| LVR-A | RA-0231 · Lakshmi K · 16 Dec | Released after commercial and director review. Six resources for 1 m³. Direct cost ₹5,834.70. Utilities 1%, overhead 7.5% and profit 7.5% give ₹6,768.25 before output GST. |
| LVR-A | Towers C and D · Naveen R · 19 Dec | Draft client BOQ shares the 14 unpriced lines of EST-0012. |
| NH44-B | EST-0015 v2 · Vamsi D · 19 Dec | Draft with 186 items, six stale revision references and 15 unpriced items. Foundations 03.02 includes the unpriced 2,860 m³ pile item. |
| NH44-B | RA-0244 · Vamsi D · 18 Dec | Draft pile concrete M35 analysis. The recommended November plant source is kept separate from the rate used. |
| NH44-B | EX-4 · Vamsi D · 18 Dec | Checked. Three analyses use the October ₹1,840 hourly entry. The November Machinery calculation excluding diesel is ₹1,960. |

The four project totals are computed from stored documents, lines and release revisions.

| Project | Estimates in progress | Unpriced | Stale | Waiting |
| --- | ---: | ---: | ---: | ---: |
| LVR-A | 2 | 14 | 3 | 2 |
| NH44-B | 2 | 15 | 6 | 1 |

The seed created 11 headers, 13 resource lines, 9 sections, 599 items and one machine review. Five supporting documents supply approvals and revised rates behind the six visible records. The additional NH44-B item belongs to the supporting estimate. Unspecified BOQ titles and balances, supporting documents, generator hours and allocations are illustrative demo inputs. The two imported analysis references use separate series numbers RA-0001 and RA-0004. WBS codes are left for the later page.

The estimate seed reused the November BP-1 M30 and BP-2 M35 entries at ₹4,860 and ₹5,120 per m³. It added nine dated sources for cement, steel, curing compound, mason, beldar, fitter, CP-1, EX-4 and TP-08. BP-1 M40 at ₹5,490 is the additional demonstration grade for 096. The existing cement survey predates the quotation and remains separately identifiable. No requested business row was skipped. The second seed wrote zero rows.

## Screen review

| Pattern | Pages | Shared components |
| --- | --- | --- |
| Dashboard | Plant home | Work list, tiles, workflow detail and month close |
| Control room | Plant control room | Approval steps, machine choices and release plan |
| Register and detail | Batching Plants, Mix Designs, Concrete Requisitions, Production Schedule, Batch Records, Delivery Tickets, Ticket Receipt at Site, Batching Plant Costing, Cost per m³ by Grade, Internal Transfer Rates | Work rows, status labels, forms, proof picker, protocol and register outputs as appropriate |
| Reconciliation | Theoretical vs Actual Consumption | Material comparison, day or batch detail and signed downloads |
| Cost and entry cards | Materials, power and staff | Meter PhotoPicker, shared offline queue, facts, breakdown and rate transfer |
| Reports | Plant reports | Scoped filters, typed previews and shared print standard |

All 15 Batching Plant screens use the shared shell and module patterns. The linked rate library is an additional Estimates screen. No page required an exception to the kit. The reference ZIP containing pictures/Step-08-Plant/18-rmc-*.png was unavailable. The four screens specified for comparison were reviewed against the running application at 390 and 1280 px. A reference-image comparison remains outstanding.

## Verification

| Check | Latest result |
| --- | --- |
| Fresh migration and demo seed twice | 81 migrations. The first seed wrote 61,106 rows including audit. The second wrote 0. |
| npm run erp:migration-check | 59 passed, 0 failed. Includes rollback and fresh reapplication. |
| npm run erp:db-lint | 202 tables checked. |
| npm run erp:db-check | Integrity, foreign keys, schema, 81 checksums and the CLS audit chain verified. The repository has no separate erp:schema-diff script. |
| npm run erp:permission-audit | 576 method and path pairs, 34 roles and 126 permissions checked. |
| npm run lint and npm run typecheck | Both exited 0. |
| npm run build and npm run erp:bundle-budget | Production build and bundle checks exited 0. |
| node scripts/fullstack_smoke.mjs | All four scenarios and their audit checks passed. Kiran J and Ravi T observed the same approval and delivery sequence through receipt, with two separate file links. |
| npm run erp:route-check | 208 passed initially. The remaining 11 passed with --last-failed --workers=2. The final full test run passed all routes together. |
| Seven requested Batching Plant Playwright specifications | All 24 cases passed across the initial run and four corrected reruns. All passed together again in npm test. The normal and XL checks cover 360, 390, 768 and 1280 px, console errors, horizontal overflow and touch sizes. |
| npm test | Final uninterrupted run passed all 258 unit and server tests and all 333 browser tests, with zero failures or skips. |
| Export inspection | ZIP integrity and both reconciliation formats verified. The PDF's final page contains the three signature boxes. Both receipt formats include two photos. |
| Development startup | Interface and API started with a separate demo database. Both health checks returned ok with 81 migrations. |

The local implementation commit is `2ea613e` on `work`. The patch starts at `5003b9e` and contains the 096–099 source, tests and documentation. The earlier 095 work is a prerequisite. No remote branch was changed.

## Changed files

| File | Change |
| --- | --- |
| `docs/erp/DB_CHANGES.md` | Documents the three migrations and rollback implications. |
| `docs/erp/FLAGS.md` | Records development, test and demo defaults for electricity and Estimates. |
| `docs/erp/NAMES_MAP.md` | Maps permissions, units, meter and period rules to their routes. |
| `docs/erp/PERMISSION_BASELINE.json` | Adds batching reports, estimate register and rate-library permissions. |
| `e2e/admin-checks.js` | Counts all nine report approval chains in shared route checks. |
| `e2e/core-home.spec.js` | Includes the two live power parameters per project. |
| `e2e/core-pages.spec.js` | Checks Batching Plant alongside the other eight chains in print setup. |
| `e2e/mdm-pages.spec.js` | Selects a workflow-approved catalogue rate for the protocol check. |
| `e2e/rmc-delivery.spec.js` | Verifies receipt previews and proof downloads after a site delivery. |
| `e2e/rmc-home.spec.js` | Captures the four dashboard sizes without replacing previous reviews. |
| `e2e/rmc-power-staff.spec.js` | Submits a meter photo, checks labour and payroll, sends costs and tests a restricted login. |
| `e2e/rmc-reports.spec.js` | Filters reports and verifies the PDF sign-off panel, Excel and ZIP downloads. |
| `e2e/rmc-review.js` | Captures responsive screenshots and checks clipping at normal and XL sizes. |
| `migrations/20261222010500_rmc_energy.down.sql` | Removes only the new energy schema, flags and links during rollback. |
| `migrations/20261222010500_rmc_energy.up.sql` | Creates plant settings, readings, postings to plants, costs, machine hours and source links. |
| `migrations/20261222010600_rmc_reports.down.sql` | Removes the reports navigation entry and default approval chain. |
| `migrations/20261222010600_rmc_reports.up.sql` | Registers the report page and the BPIC, PLANTMGR and DIR chain. |
| `migrations/20261222010700_est_register.down.sql` | Removes the estimate tables and their workflow definition. |
| `migrations/20261222010700_est_register.up.sql` | Stores commercial documents, sections, items, analysis lines and rate reviews. |
| `scripts/fullstack_smoke.mjs` | Walks through approvals, dispatch, dual proof, sign-off and denial through HTTP. |
| `scripts/permission-audit.mjs` | Checks the new routes and the ninth sign-off chain. |
| `seeds/demo/est.js` | Seeds approved and draft analyses, numbered estimates, BOQ and EX-4 review. |
| `seeds/demo/mdm.js` | Assigns one diesel generator class per project in the existing catalogue. |
| `seeds/demo/plant.js` | Links two existing machines to the DGS classes. |
| `seeds/demo/rmc-energy.js` | Adds meter evidence, employee assignments, operating hours and dated balances. |
| `seeds/demo/rmc.js` | Runs the plant energy seed after plant and material setup. |
| `seeds/demo/two-projects.js` | Runs Estimates after the resource and plant modules. |
| `src/client/modules/core/SetupPage.jsx` | Allows the two dotted power parameter codes. |
| `src/client/modules/rmc/Library.jsx` | Displays scoped, dated rates after the transfer. |
| `src/client/modules/rmc/Operations.jsx` | Links the legacy costing and grade pages to the new breakdown. |
| `src/client/modules/rmc/Power.jsx` | Displays power, readings, payroll, period costs and the send action. |
| `src/client/modules/rmc/Reports.jsx` | Implements permission-filtered previews, export and report packs. |
| `src/client/modules/rmc/energy.css` | Styles responsive cards, bars, tables and touch targets with theme tokens. |
| `src/client/modules/rmc/index.js` | Registers the three lazy page components. |
| `src/client/modules/rmc/labels.js` | Adds Telugu labels for power, reports and rates. |
| `src/client/platform/print/DownloadButtons.jsx` | Shares the signed binary generation path between downloads and packs. |
| `src/client/platform/print/printStandard.js` | Defines the Batching Plant chain and title. |
| `src/client/platform/print/toPdf.js` | Embeds evidence images and reserves final-page signature space. |
| `src/client/platform/print/toXlsx.js` | Adds binary ZIP support and worksheet drawings for proof photos. |
| `src/server/app.js` | Installs the estimate approval resolvers. |
| `src/server/modules/core/admin.js` | Validates tariff paise and share percentages. |
| `src/server/modules/core/flags.js` | Registers the HSE and estimate feature switches. |
| `src/server/modules/core/reports.js` | Rebuilds signed report data and verifies digest, approval and row count. |
| `src/server/modules/est/index.js` | Exposes estimate reads and handles commercial decisions. |
| `src/server/modules/est/library.js` | Scopes rate sources and updates the existing Item Master price by plant, month and grade. |
| `src/server/modules/est/service.js` | Validates resources, prices analyses, issues numbers and derives project counts. |
| `src/server/modules/hr/index.js` | Registers employee-to-plant links with HR. |
| `src/server/modules/plant/rates.js` | Sends closed concrete prices during the day-two machinery job. |
| `src/server/modules/registry.js` | Mounts the Estimates module and HSE reading endpoints. |
| `src/server/modules/rmc/energy.js` | Calculates meter differences, labour, overhead shares, snapshots and library transfers. |
| `src/server/modules/rmc/index.js` | Registers all Batching Plant cost and equipment tables. |
| `src/server/modules/rmc/powerRoutes.js` | Handles reading, staff, cost-period and send requests including retries. |
| `src/server/modules/rmc/reads.js` | Uses the same cost breakdown on the existing grade register and query endpoint. |
| `src/server/modules/rmc/reportCatalog.js` | Defines the sixteen reports, their permissions and their columns. |
| `src/server/modules/rmc/reports.js` | Joins report data, computes totals, handles periods and identifies approval sources. |
| `src/server/modules/rmc/routes.js` | Mounts cost and report handlers alongside existing batching routes. |
| `src/server/modules/rmc/service.js` | Provides access control for meter evidence. |
| `src/server/modules/ui/navigation.js` | Filters new entries by dependency flags and translates navigation labels. |
| `src/server/platform/workflow/chains.js` | Defines the commercial review and project director steps. |
| `tests/core-home.test.js` | Includes the two additional live parameters for each project. |
| `tests/demo-two-projects.test.js` | Checks all six visible records, derived totals, prices and idempotency. |
| `tests/foundation-files.test.js` | Accounts for the extra four scoped meter photographs. |
| `tests/foundation-start.test.js` | Verifies migration, flag and audit counts on a fresh database. |
| `tests/mdm-reports.test.js` | Checks the combined catalogue after dated rates are added. |
| `tests/rmc-power.test.js` | Exercises readings, links, cost lines, publication, replay and scheduler controls. |
| `tests/rmc-reports.test.js` | Verifies report groups, data permission failures, sums and download signing. |
| `tests/rmc-routes.test.js` | Verifies that the rejection report carries the actual quantity and reason. |

## Screenshots

| Screen | 360 × 740 | 390 × 844 | 768 × 1024 | 1280 desktop |
| --- | --- | --- | --- | --- |
| Plant home | [360 px](fresh-ui/18-rmc/098-dashboard-home-360.png) | [390 px](fresh-ui/18-rmc/098-dashboard-home-390.png) | [768 px](fresh-ui/18-rmc/098-dashboard-home-768.png) | [1280 px](fresh-ui/18-rmc/098-dashboard-home-1280.png) |
| Control room | [360 px](fresh-ui/18-rmc/098-control-360.png) | [390 px](fresh-ui/18-rmc/098-control-390.png) | [768 px](fresh-ui/18-rmc/098-control-768.png) | [1280 px](fresh-ui/18-rmc/098-control-1280.png) |
| Batching Plants | [360 px](fresh-ui/18-rmc/098-plants-360.png) | [390 px](fresh-ui/18-rmc/098-plants-390.png) | [768 px](fresh-ui/18-rmc/098-plants-768.png) | [1280 px](fresh-ui/18-rmc/098-plants-1280.png) |
| Mix Designs | [360 px](fresh-ui/18-rmc/098-mix-designs-360.png) | [390 px](fresh-ui/18-rmc/098-mix-designs-390.png) | [768 px](fresh-ui/18-rmc/098-mix-designs-768.png) | [1280 px](fresh-ui/18-rmc/098-mix-designs-1280.png) |
| Concrete Requisitions | [360 px](fresh-ui/18-rmc/098-requisitions-360.png) | [390 px](fresh-ui/18-rmc/098-requisitions-390.png) | [768 px](fresh-ui/18-rmc/098-requisitions-768.png) | [1280 px](fresh-ui/18-rmc/098-requisitions-1280.png) |
| Production Schedule | [360 px](fresh-ui/18-rmc/098-production-360.png) | [390 px](fresh-ui/18-rmc/098-production-390.png) | [768 px](fresh-ui/18-rmc/098-production-768.png) | [1280 px](fresh-ui/18-rmc/098-production-1280.png) |
| Batch Records | [360 px](fresh-ui/18-rmc/098-batches-360.png) | [390 px](fresh-ui/18-rmc/098-batches-390.png) | [768 px](fresh-ui/18-rmc/098-batches-768.png) | [1280 px](fresh-ui/18-rmc/098-batches-1280.png) |
| Delivery Tickets | [360 px](fresh-ui/18-rmc/098-delivery-tickets-360.png) | [390 px](fresh-ui/18-rmc/098-delivery-tickets-390.png) | [768 px](fresh-ui/18-rmc/098-delivery-tickets-768.png) | [1280 px](fresh-ui/18-rmc/098-delivery-tickets-1280.png) |
| Ticket Receipt at Site | [360 px](fresh-ui/18-rmc/098-receipt-360.png) | [390 px](fresh-ui/18-rmc/098-receipt-390.png) | [768 px](fresh-ui/18-rmc/098-receipt-768.png) | [1280 px](fresh-ui/18-rmc/098-receipt-1280.png) |
| Material reconciliation | [360 px](fresh-ui/18-rmc/098-material-360.png) | [390 px](fresh-ui/18-rmc/098-material-390.png) | [768 px](fresh-ui/18-rmc/098-material-768.png) | [1280 px](fresh-ui/18-rmc/098-material-1280.png) |
| Batching Plant Costing | [360 px](fresh-ui/18-rmc/098-costing-360.png) | [390 px](fresh-ui/18-rmc/098-costing-390.png) | [768 px](fresh-ui/18-rmc/098-costing-768.png) | [1280 px](fresh-ui/18-rmc/098-costing-1280.png) |
| Cost per m³ by Grade | [360 px](fresh-ui/18-rmc/098-cost-report-360.png) | [390 px](fresh-ui/18-rmc/098-cost-report-390.png) | [768 px](fresh-ui/18-rmc/098-cost-report-768.png) | [1280 px](fresh-ui/18-rmc/098-cost-report-1280.png) |
| Internal Transfer Rates | [360 px](fresh-ui/18-rmc/098-transfer-rates-360.png) | [390 px](fresh-ui/18-rmc/098-transfer-rates-390.png) | [768 px](fresh-ui/18-rmc/098-transfer-rates-768.png) | [1280 px](fresh-ui/18-rmc/098-transfer-rates-1280.png) |
| Materials, power and staff | [360 px](fresh-ui/18-rmc/098-power-staff-360.png) | [390 px](fresh-ui/18-rmc/098-power-staff-390.png) | [768 px](fresh-ui/18-rmc/098-power-staff-768.png) | [1280 px](fresh-ui/18-rmc/098-power-staff-1280.png) |
| Plant reports | [360 px](fresh-ui/18-rmc/098-reports-360.png) | [390 px](fresh-ui/18-rmc/098-reports-390.png) | [768 px](fresh-ui/18-rmc/098-reports-768.png) | [1280 px](fresh-ui/18-rmc/098-reports-1280.png) |
| Meter entry | [360 px](fresh-ui/18-rmc/098-meter-360.png) | [390 px](fresh-ui/18-rmc/098-meter-390.png) | [768 px](fresh-ui/18-rmc/098-meter-768.png) | [1280 px](fresh-ui/18-rmc/098-meter-1280.png) |
| Closed grade rates | [360 px](fresh-ui/18-rmc/098-cost-360.png) | [390 px](fresh-ui/18-rmc/098-cost-390.png) | [768 px](fresh-ui/18-rmc/098-cost-768.png) | [1280 px](fresh-ui/18-rmc/098-cost-1280.png) |
| Rate library | [360 px](fresh-ui/18-rmc/098-rate-library-360.png) | [390 px](fresh-ui/18-rmc/098-rate-library-390.png) | [768 px](fresh-ui/18-rmc/098-rate-library-768.png) | [1280 px](fresh-ui/18-rmc/098-rate-library-1280.png) |
| Reconciliation report | [360 px](fresh-ui/18-rmc/098-reconciliation-360.png) | [390 px](fresh-ui/18-rmc/098-reconciliation-390.png) | [768 px](fresh-ui/18-rmc/098-reconciliation-768.png) | [1280 px](fresh-ui/18-rmc/098-reconciliation-1280.png) |
| Confirmed receipt | [360 px](fresh-ui/18-rmc/098-received-360.png) | [390 px](fresh-ui/18-rmc/098-received-390.png) | [768 px](fresh-ui/18-rmc/098-received-768.png) | [1280 px](fresh-ui/18-rmc/098-received-1280.png) |

Visual approval: pending with the owner
