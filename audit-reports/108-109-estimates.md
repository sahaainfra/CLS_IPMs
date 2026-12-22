# 108–109 · Estimate reports and module verification

## Server and storage

| Change | Behaviour |
| --- | --- |
| `20261222070000_est_reports.up.sql` | Registers the menu entry after Bid Price and inserts the two provisional chains. |
| `20261222070000_est_reports.down.sql` | Removes the migration-owned menu and default chains. Keeps company overrides and sign-off evidence. |
| `ui_navigation_entries` | Gates /est/reports with ff.est.p0901 and est.estimate.view. |
| `core_signoff_chains` | Estimate and rates use EST, COMMGR and DIR pending Step 24. Project analyses use PM for the reviewer. |
| `core_report_signoffs` | Reuses the existing signed-download ledger and its request-key replay protection. |
| `est_settings` | Stores CREDIT or LOAD for new analyses and estimates, alongside existing commercial settings. |
| `est_items` | Persists section and line references for imports and retains them across repricing. |
| `proj_wbs` | Issues missing references once at final approval inside the workflow transaction. Preserves existing project names and numbers. |
| GET /api/v1/est/reports | Returns authorized reports, record filters, dates and four totals for the selected projects. |
| GET /api/v1/est/reports/:key | Returns server-projected columns, rows, totals, notes, an optional approved workflow reference and a digest. |
| GET /api/v1/est/estimates/:id/priced-boq | Exports the priced BOQ with optional WBS suppression, including the client's layout in Excel and PDF. |
| GET and PUT /api/v1/est/settings | Reads and validates the company GST treatment with est.settings.edit. |
| POST /api/v1/core/report-signoffs | Revalidates project, permissions, time period, row count, digest and workflow identity before recording each Excel or PDF. |
| GET /api/v1/workflow/protocol/signoff | Supplies names from the actual approval history. Multi-record reports and drafts have blank signatures. |

### Server checks

The report suite covers 20 report keys in six groups, cross-project denial, unauthorized role denial, version and date filters, WBS omission, bid wording, GST reconciliation, stale data rejection, sign-off replay and the company GST option. Lakshmi can access 19 reports. The wage report requires the additional HR permission, which is tested with a scoped assignment.

The demo returns 4 estimates in progress, 29 unpriced items, 9 stale items and 3 approvals waiting. RA-0231 has ₹5,834.70 direct cost and a ₹6,768.25 unit rate. The ₹8,38,800.00 taxable amount plus ₹75,492.00 each of CGST and SGST equals ₹9,89,784.00. When supplier state is missing, the tax report discloses the local split assumption. Confirm with the tax adviser.

| Server change | Migration | Route or job | Evidence | Result |
| --- | --- | --- | --- | --- |
| MACHINERY and PLANT | 20261222060000_est_pricing | GET /est/rate-sources and PUT /est/resource-rates/:id | estimate-walk and est-pricing | Passed |
| GST treatment | 20261222060000_est_pricing | PUT /est/settings | est-reports | Passed |
| Monthly publication | 20261221080000_plant_shifts_rates and 20261222010500_rmc_energy | scheduledRates day-two job | plant-routes and rmc-power | Passed |
| Item Master work item link | 20261222060000_est_pricing | POST /est/estimates/:id/boq | est-pricing | Passed |
| Margin target | 20261222060000_est_pricing | GET /est/estimates/:id/summary | est-pricing | Passed |
| PLANT_CONCRETE | 20261222060000_est_pricing | GET /mdm/rate-analyses/:id/builder | est-pricing and est-reports | Passed |
| WBS storage and project handover | 20261222060000_est_pricing and 20261219040000_proj_projects | POST /est/estimates/:id/boq and GET /proj/projects | estimate-walk, est-routes and est-pricing | Passed |
| Estimate approval | 20261222010700_est_register | POST /est/estimates/:id/submit and POST /workflow/tasks/:id/act | estimate-walk, est-approval and est-routes | Passed |

### End-to-end evidence

The isolated live server walk checks EX-4 at ₹1,960.00 and BP-1-M30 at ₹4,860.00, publishes both rates, recalculates and amends RA-0231, and gets Ramesh's approval. Lakshmi creates a tender revision of EST-0012, reprices stale lines, validates and imports five rows, and prices 03.04 at ₹6,651.56 with 14% markup. A commercial return with a remark, resubmission, and approval by Anil and Mahesh publish LVR-A.03.004 to project WBS. All three users see the approved workflow and WBS. This follows the configured Commercial Manager and Project Director chain. The provisional print roles remain subject to Step 24.

The 390 px browser walk checks the same five-row tender, uses the pricing dialog, completes all five review checks, submits, approves as both managers and verifies the named sign-off in the phone preview. The report tests inspect XLSX contents and extracted PDF text for RA-0231 and Lakeview BOQ, including the three boxes on the last page, the draft stamp and a client ZIP without the WBS reference.

## Files

| Path | Purpose |
| --- | --- |
| src/server/modules/est/reportCatalog.js | Six report groups, schemas, flags and permissions. |
| src/server/modules/est/reportRows.js | Estimate, rate, tax, resource and measurement joins. |
| src/server/modules/est/reports.js | Scope, filters, totals, single-record identity and digest. |
| src/server/modules/est/routes.js | Menu and keyed report reads. |
| src/server/modules/est/priced.js | Shared rows and signed exports for the existing server file. |
| src/server/modules/est/pricingRoutes.js | Pass file options and expose GST defaults. |
| src/server/modules/est/settings.js | Validate GST treatment choices. |
| src/server/modules/est/analysis.js | Apply company treatment to new analyses. |
| src/server/modules/est/documents.js | Default new estimates and preserve legacy import references. |
| src/server/modules/est/handover.js | Validate, number and publish project WBS records. |
| src/server/modules/est/index.js | Invoke handover on final estimate approval. |
| src/server/modules/core/reports.js | Integrate report checks and workflow signatures with the download ledger. |
| src/shared/reportSignOff.js | Use the same maker and reviewer attribution on phones and files. |
| src/client/modules/est/index.js | Lazy-load the reports route. |
| src/client/modules/est/EstimateReports.jsx | Project and period controls, grouped reports, preview, exports and ZIP. |
| src/client/modules/est/estimateReports.css | Responsive panels, filters, touch targets and table scrolling. |
| src/client/modules/est/Defaults.jsx | Commercial manager's GST selector. |
| src/client/modules/est/labels.js | Telugu controls and headings. |
| src/client/modules/est/wbsRef.js | Allocate valid sub-item codes beyond 999 unstructured lines. |
| src/client/platform/print/printStandard.js | Register provisional chain names and designations. |
| src/client/platform/print/ReportPhoneView.jsx | Support a preview-only page without exporting truncated rows. |
| src/client/platform/print/reportDocument.js | Show two decimal places for monetary values. |
| scripts/estimate-walk.mjs | Reusable real-API tender and approval scenario. |
| scripts/fullstack_smoke.mjs | Run the tender scenario and verify eleven sign-off chains. |
| scripts/permission-audit.mjs | Audit report rights and chain counts. |
| tests/est-reports.test.js | Verify results, denial, signatures, replay and GST. |
| tests/est-pricing.test.js | Verify long imports and approved Item Master links. |
| tests/est-routes.test.js | Check the project reference after a legacy import. |
| tests/foundation-start.test.js | Expect 86 migrations for this step. |
| e2e/admin-checks.js | Check all eleven shared print chains. |
| e2e/core-pages.spec.js | Extend print settings assertions to the new titles. |
| e2e/estimate-session.js | Share sign-in, real record lookup, touch checks and screenshots. |
| e2e/est-home.spec.js | Compare the visible rates against source counts and capture the dashboard. |
| e2e/est-pages.spec.js | Distinguish record tabs from grid filters and save captures. |
| e2e/est-rate-pages.spec.js | Collect the four administration views in the module folder. |
| e2e/est-rates.spec.js | Exercise all four source categories. |
| e2e/est-pricing.spec.js | Verify the builder and cost tabs. |
| e2e/est-boq.spec.js | Check import validation, additions and WBS lookup. |
| e2e/est-approval.spec.js | Complete the tender on a phone and check PM masking. |
| e2e/est-reports.spec.js | Verify scope, Excel, PDF, ZIP, signatures, stamp and denial. |
| docs/erp/DB_CHANGES.md | Document the reversible registration migration. |
| docs/erp/FLAGS.md | Extend the existing estimate flag description. |

## Screen review

| Pattern | Pages and shared components |
| --- | --- |
| Dashboard | Estimates home uses ScopedHome, work list, steps and capture sheets. |
| List and detail | Estimates, take-offs, BBS, rate analysis register, rate library and schedule editions use work rows, panels, status text and record actions. |
| Record | Estimate, take-off, BBS editor and rate analysis builder use tabs or sections, the shared workflow and capture or editor sheets. |
| Form | New estimate, client import, review, bid finalisation and rate impact use server validation and shared actions. |
| Matrix or report | Comparison, resource summary, BBS summary, MTO delta, MTO explosion, rates and reports use scoped tables or cards and workdesk state handling. Reports use ReportPhoneView and the print kit. |

Some existing records and matrices compose workdesk controls and local sections directly. They do not all instantiate WorkList, DetailPanel or PageHeader by name. The original Step 9 design ZIP and its reference PNGs were absent. The comparisons use the running views and prior repository captures. Exact comparison to the design pictures remains unverified.

### Checks

The original Estimates checkout passed these checks before integration with the later Projects work.

- 86 migrations, including a fresh install and repeat demo seed with 61,268 writes followed by zero. All 59 migration checks passed. Database lint covered 210 tables. The permission audit checked 649 method and path pairs. There is no schema-diff script.
- Lint, type checking and the production build passed. The real-server smoke script passed all four scenarios with audit verification.
- The npm test run completed all 277 Node tests and the three report browser projects. A separate six-test pricing run also checked the new Item Master link.
- The route check targeted the Estimates suites. The first run passed 20 of 24 cases. After correcting the ambiguous tab selector and missing assertion import, all nine approval, pricing and page cases passed on rerun. Together with reports, all 27 module cases passed across the three browser projects. The phone project covers both 360 and 390 px. All six compact and shell visual cases passed.
- There are 44 captures at each width. The browser runs used isolated seeded Express servers with extended startup timeouts. The browser checks were scoped to the affected modules and shared layouts.

[All module captures](fresh-ui/09-est/) include the 360 and 1280 px page sets.

![Estimate reports at 360 px](fresh-ui/09-est/reports-360.png)
![Estimate reports at 1280 px](fresh-ui/09-est/reports-1280.png)

Visual approval: pending with the owner
