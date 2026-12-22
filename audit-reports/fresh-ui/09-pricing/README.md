# Estimates pricing, prompts 104–107

## Server

Migration `20261222060000_est_pricing` runs after the Step 9 rate pages. Its down script restores navigation and removes unused approval definitions. The down script keeps commercial data and added columns. Reapplying the migration skips existing columns.

| Table | Change |
|---|---|
| est_settings | Stores versioned company defaults, margin target and the comparison band. |
| est_rate_sources | Adds place level, state and city and normalizes legacy machine and plant sources. |
| est_resources | Saves resource type and source evidence with the analysis. |
| est_items | Stores client order, a stable WBS code, pricing detail and an optional Item Master reference. |
| est_documents | Stores the GST treatment and keeps profile and cost inputs in document settings. |
| est_reviews | Adds per-check evidence with author, time and comment. |
| ui_navigation_entries | Moves the rates page to Estimates and uses mdm.analyse.view with ff.est.p0901. |
| wf_definitions | Adds the project, standard library and variation analysis chains. |

### HTTP endpoints

Paths are relative to `/api/v1`. A stands for either `/mdm/rate-analyses` or `/mdm/analyses`. E stands for `/est/estimates/:id`.

| Method and path | Purpose |
|---|---|
| GET /est/rate-sources | Read dated library prices alongside machine, wage and closed plant figures. |
| GET /est/resource-rates/lookup | Resolve a rate at project, city, state or central level. |
| PUT /est/resource-rates/:id | Publish a checked source through the existing library. |
| GET /hr/labour/wage-rates | Alias the HR wage register under the existing HR permission. |
| GET /est/settings | Read the three company settings. |
| PUT /est/settings | Save a validated setting as Commercial Manager. |
| GET /mdm/rate-analyses | Include eligible projects for the New analysis action. |
| POST /mdm/rate-analyses/impact | Recalculate the analysis and the effect of the input on direct BOQ cost. |
| GET A/:id/builder | Retrieve the resource groups, profile, checks, schedule and workflow. Use new for a blank draft. |
| POST A/start | Prepare a template or copy without persisting it. |
| POST A | Save a draft analysis. |
| PUT A/:id | Update a draft or returned version. |
| POST A/:id/recalculate | Preview amounts on the server. |
| POST A/:id/submit | Validate saved rates and submit or resubmit via MDM_RATE_ANALYSIS. |
| POST A/:id/amend | Copy a released version into a new draft. |
| POST /est/estimates | Create a draft with versioned company defaults. |
| POST /est/edit | Validate changes to the cost profile and capture the reason. |
| GET /est/taxes | Return basis-date tax choices and defaults. |
| POST E/version | Create an estimate or tender version and copy client codes and WBS references. |
| POST E/boq | Check or atomically import up to 2,000 input rows. |
| GET E/items | Read grouped items with role-based pricing fields. |
| GET E/items/suggest-analysis | Rank current released analyses with matching units. |
| POST E/items/preview | Preview the selling rate. |
| PUT E/items | Save price selections or renumber items. |
| POST E/reprice | Apply new released versions to stale lines. |
| GET E/unbalanced | Return comparison totals and lines outside the band. |
| GET E/priced-boq | Generate a CSV, Excel or PDF download. |
| GET E/summary | Read the waterfall, approval chain, review status and largest items. |
| PUT E/indirects | Update months and monthly cost. |
| PUT E/risks | Update risk owners, probabilities and impacts. |
| PUT E/terms | Record a reason for changed commercial terms. |
| GET E/review | Read the review linked to this version. |
| POST E/reviews | Save the five checks and evidence. |
| POST E/submit | Check readiness and start or resume approval. |
| GET E/history | Read approval progress. |
| POST E/act | Pass an approval action to the workflow service. |
| POST E/withdraw | Request withdrawal through the workflow service. |
| GET E/bid-summary | Return the current bid with access checks. |
| POST E/bid-preview | Show the effect of a discount without saving it. |

Existing routes for estimate register, review, bid price and submit share the updated calculations and review checks. The existing Item Master rate register, RMC cost report, HR wage register and monthly plant rate calculation supply source data. Analysis approval uses RA_PM, RA_DIR or RA_COMMGR according to scope. Estimate approval retains EST_COMMERCIAL. Bid changes use the existing EST_BID workflow. Only DIR holds est.bid.edit in the baseline.

## Checks

| Check | Result |
|---|---|
| `npm run migrate` | Database at migration 85. Repeat run reported “Nothing to apply”. |
| `npm run erp:db-lint` | 210 tables checked. |
| `npm run erp:permission-audit` | 647 registered method and path pairs, 34 roles and 139 permissions checked. |
| `npm run erp:migration-check` | 58 of 59 passed in the first run. The expected audit count was missing the three new settings. All six foundation-start tests passed on rerun, including rollback, reapplication and repeat seeding. |
| `node --test tests/est-pricing.test.js` | 5 passed. Includes 1,200 rows, immutable amendment, source precedence, rate grouping, review gates, masking, version type and both cost plans. |
| Estimates, MDM rates and foundation-start regression run | 17 passed across est-home, est-routes, mdm-rates and foundation-start. |
| Pricing, estimate routes and HR home run | 10 passed. Some checks overlap the two runs above. |
| `npm test` | Started during implementation. 260 of 268 unit checks passed on that run. Its eight failures were in est-routes, foundation-home, foundation-protocol, foundation-start, hr-home and mdm-rates. All eight subsequently passed in targeted runs. The full command did not proceed to Playwright. |
| `npm run erp:route-check` and Playwright, scoped to pricing | The rates, builder, import, grid, costs, review and bid checks passed across 360, 390, 768 and 1280 px, including XL and touch size checks. The 390 px test priced a new item, completed review, submitted, approved as Commercial Manager and checked a project manager's masked view. New analysis creation and typed machine pricing passed at all four widths. The desktop project also verified the Excel, PDF and CSV responses. |
| Compact layout and shell visual suites | All six device projects passed including the separate rerun of the mobile compact test. Browser runs used separate local fixtures. Slow fixture starts required reruns on the shared host. |
| `npm run build`, `npm run typecheck`, `npm run lint`, `git diff --check` | Passed. |
| Live app | HTTP 200 on the Vite home page and proxied health endpoint. The API reported healthy database and migration count 85. |

The full repository browser suite was not run. The browser checks above used a real Express API and isolated seeded SQLite databases. The export tests verified file signatures and the WBS in CSV. They did not visually inspect each printed page.

The validated rate analysis has a direct unit cost of ₹5,834.70 and an analysis rate of ₹6,768.25. A BOQ markup of 14% on the direct cost gives ₹6,651.56, 6.3% below ₹7,100.00. The code for item 03.04 remains `LVR-A.03.004` after renumbering. The demo project totals are ₹131.40 Cr cost and ₹147.85 Cr selling for Lakeview, and ₹76.90 Cr cost and ₹85.95 Cr selling for NH-44.


## Files

| File | Change |
|---|---|
| `docs/erp/DB_CHANGES.md` | Document the migration and preservation of commercial history. |
| `docs/erp/FLAGS.md` | Record the scope of the estimate flags. |
| `docs/erp/PERMISSION_BASELINE.json` | Define analysis, rate, settings and director permissions. |
| `e2e/admin-checks.js` | Let a suite set a timeout covering fixture startup and every viewport. |
| `e2e/est-pages.spec.js` | Exercise review on an editable draft. |
| `e2e/est-pricing.spec.js` | Check screens, BOQ pricing, review, approval and role masking. |
| `e2e/est-ra-builder.spec.js` | Exercise new analysis creation, typed rates and exports. |
| `migrations/20261222060000_est_pricing.down.sql` | Restore the previous navigation and retire unused chains. |
| `migrations/20261222060000_est_pricing.up.sql` | Install the columns, settings table, navigation and chains. |
| `scripts/permission-audit.mjs` | Include pricing route guards in the audit. |
| `seeds/demo/est.js` | Seed company defaults, sources and both project cost plans. |
| `seeds/demo/estimate-pages.js` | Load prior review evidence and the draft checklist. |
| `src/client/modules/est/Builder.jsx` | Edit grouped components, preview costs and submit an analysis. |
| `src/client/modules/est/Cost.jsx` | Present the waterfall, indirects, risks and approval actions. |
| `src/client/modules/est/Defaults.jsx` | Edit the three commercial settings. |
| `src/client/modules/est/EstimateForm.jsx` | Load defaults and record the reason for changes. |
| `src/client/modules/est/Grid.jsx` | Filter, compare and price BOQ items. |
| `src/client/modules/est/Import.jsx` | Map columns, check pasted or workbook rows and attach photos. |
| `src/client/modules/est/Pages.jsx` | Connect the estimate screens and loading states. |
| `src/client/modules/est/Rates.jsx` | Present materials, machines, plant and labour tabs. |
| `src/client/modules/est/Records.jsx` | Connect estimate details, versions and pricing tabs. |
| `src/client/modules/est/Reports.jsx` | Display WBS references in comparisons. |
| `src/client/modules/est/Review.jsx` | Present evidence, assumptions, discount and bid calculations. |
| `src/client/modules/est/api.js` | Normalize pasted columns, quantities and rates. |
| `src/client/modules/est/common.jsx` | Share write handling between estimation forms. |
| `src/client/modules/est/excel.js` | Read up to 2,000 data rows and selectable worksheet columns. |
| `src/client/modules/est/index.js` | Register the Rates for analysis page. |
| `src/client/modules/est/labels.js` | Add labels for the pricing screens. |
| `src/client/modules/est/pricing.css` | Lay out groups, price cards, tabs and mobile actions. |
| `src/client/modules/est/wbsRef.js` | Build section and item references on both client and server. |
| `src/client/modules/mdm/RatePages.jsx` | Open the builder and start a new analysis from the register. |
| `src/client/modules/rmc/Library.jsx` | Move the rate interface to Estimates. |
| `src/client/modules/rmc/index.js` | Remove the previous rates registration. |
| `src/client/platform/rates/rateSources.js` | Classify a source and describe its age. |
| `src/server/modules/est/analysis.js` | Compute groups and add-ons and manage approval-ready versions. |
| `src/server/modules/est/boq.js` | Check and import rows, assign WBS codes, price lines and version estimates. |
| `src/server/modules/est/cost.js` | Build the waterfall, indirects, risk values and sensitivity. |
| `src/server/modules/est/documents.js` | Check overrides, readiness and snapshot revisions. |
| `src/server/modules/est/home.js` | Integrate pricing into the estimate register. |
| `src/server/modules/est/index.js` | Enforce review evidence on approval and register the analysis resolver. |
| `src/server/modules/est/library.js` | Publish location and source details. |
| `src/server/modules/est/pages.js` | Expose draft options and cost defaults. |
| `src/server/modules/est/priced.js` | Render client BOQ downloads through the print kit. |
| `src/server/modules/est/pricingRoutes.js` | Mount scoped routes with feature, permission and retry checks. |
| `src/server/modules/est/review.js` | Track review evidence and separate discount preview from editing. |
| `src/server/modules/est/routes.js` | Register the pricing API. |
| `src/server/modules/est/service.js` | Read versioned resources, calculate direct prices and mask cost fields. |
| `src/server/modules/est/settings.js` | Validate and persist commercial defaults. |
| `src/server/modules/est/sources.js` | Resolve GST, library levels and comparisons to operational sources. |
| `src/server/modules/hr/labour.js` | Expose the wage list alias. |
| `src/server/modules/mdm/rates.js` | Identify eligible projects and calculate impact from direct unit costs. |
| `src/server/platform/db/index.js` | Handle reapplication after a data-preserving rollback. |
| `src/server/platform/workflow/chains.js` | Register scoped analysis workflows. |
| `src/shared/rupees.js` | Express bid values in Indian number words. |
| `tests/est-pricing.test.js` | Exercise the four pricing features against the real server. |
| `tests/est-routes.test.js` | Cover the review gate, draft filtering and director discount. |
| `tests/foundation-start.test.js` | Check the new migration count and audited settings. |
| `tests/mdm-rates.test.js` | Check direct cost impact after markup. |

## Screenshots

| Screen | 360 px | 390 px | 768 px | 1280 px |
|---|---|---|---|---|
| Materials | [360](materials-360.png) | [390](materials-390.png) | [768](materials-768.png) | [1280](materials-1280.png) |
| Machines | [360](machines-360.png) | [390](machines-390.png) | [768](machines-768.png) | [1280](machines-1280.png) |
| Plant | [360](plant-360.png) | [390](plant-390.png) | [768](plant-768.png) | [1280](plant-1280.png) |
| Labour | [360](labour-360.png) | [390](labour-390.png) | [768](labour-768.png) | [1280](labour-1280.png) |
| Builder | [360](builder-360.png) | [390](builder-390.png) | [768](builder-768.png) | [1280](builder-1280.png) |
| Import | [360](import-360.png) | [390](import-390.png) | [768](import-768.png) | [1280](import-1280.png) |
| Items | [360](items-360.png) | [390](items-390.png) | [768](items-768.png) | [1280](items-1280.png) |
| Summary | [360](summary-360.png) | [390](summary-390.png) | [768](summary-768.png) | [1280](summary-1280.png) |
| Indirects | [360](indirects-360.png) | [390](indirects-390.png) | [768](indirects-768.png) | [1280](indirects-1280.png) |
| Risks | [360](risks-360.png) | [390](risks-390.png) | [768](risks-768.png) | [1280](risks-1280.png) |
| Review | [360](review-360.png) | [390](review-390.png) | [768](review-768.png) | [1280](review-1280.png) |
| Approvals | [360](approvals-360.png) | [390](approvals-390.png) | [768](approvals-768.png) | [1280](approvals-1280.png) |
| Bid | [360](bid-360.png) | [390](bid-390.png) | [768](bid-768.png) | [1280](bid-1280.png) |

## Decisions and limits

- The attached briefs reference a separate design ZIP. The screens use the repository's compact shell and workdesk components. The screenshots show the running application with seeded records.
- The demo records preserve the historical project cost plans and allocations. New priced rows use direct costs, risk-weighted contingency and item markups. Realized profit is the selling subtotal less cost and overhead. Lakeview’s historical v3 is already in approval with 14 unpriced lines. Fresh submissions must clear pricing and review checks.
- Until the later profile and schedule services exist, the company settings supply add-ons and the estimator enters the place cost index. The bill option uses a released analysis for the work item. Workbook mapping is local to the BOQ import screen. Photo attachment uses the existing record file flow.
- The changes have not been deployed. Demo seeding is opt-in, and tests use isolated databases.

Visual approval: approved by the owner
