# 141 · Budget module review

## Server and database

- `20261223150000_planning` supplies the schedules used by Budget. No Budget schema change was needed.
- `plan_documents` selects the approved schedule in the caller’s project.
- `plan_activities` supplies activity intervals by WBS.
- `bud_phases` stores the reconciled FROM_SCHEDULE profile.
- `bud_checks` supplies references for stopped Planning lines.
- `POST /api/v1/bud/budgets/:id/phasing/generate` weights each month by overlapping activity days and uses project weights for unassigned nodes. An absent schedule or an inaccessible project cannot generate phases.
- `GET /api/v1/bud/compare?module=plan` groups current figures by cost head for authorized readers.

### Server coverage

W denotes 20261223120000_budget_workbench, A denotes 20261223130000_budget_approval_cash, C denotes 20261223140000_budget_control and P denotes 20261223150000_planning. Paths are relative to /api/v1/bud. Test names omit the bud- prefix.

| Change | Migration | Route | Test | Result |
|---|---|---|---|---|
| Plant concrete | W | generate/preview | routes | Pass |
| Head office and profit snapshot | W | generate/preview | routes, generate | Pass |
| Estimate norms and fallback | W | generate | generate | Pass |
| WBS sale | W | budgets/:id/views | sale-by-wbs, routes | Pass |
| Project target | W | budgets/:id/margin | home, walk | Pass |
| Item and tax code | W | budgets/:id | routes, sale-gst | Pass |
| Margin after office | W | budgets/:id/margin | sale-gst | Pass |
| Change reasons and evidence | A, C | changes, budgets/:id/amend, core files | changes, revisions | Pass |
| Billing and payment lags | A | budgets/:id/billing-plan, payment-lags | cash-flow, generate | Pass |
| Schedule phasing | A, P | budgets/:id/phasing/generate | generate | Pass |
| Cost event ingestion | C | ledger | ledger-ui | Event replay passed. Future producer modules are outside this run |
| Revision reasons and bulk rate | C | budgets/:id/adjust | revisions | Pass |
| Maker and Finance | A, C | budgets/:id/submit, workflow tasks | walk, approval | Pass |
| Stage, quantity, item and revision checks | C | check | gate | Pass |

## Changed files

- `src/client/platform/workdesk/BudgetCompare.jsx` links each visible project to its scoped Budget dashboard.
- `tests/bud-compare.test.js` reconciles Estimate, Budget and ledger costs and tests denial on seven comparisons.
- `e2e/bud-compare.spec.js` follows the Projects link and checks the total.

- `src/server/modules/plan/phasing.js` calculates schedule weights.
- `src/server/modules/bud/phasing.js` applies them to line costs and sales.
- `src/server/modules/bud/ledger.js` enables the Planning comparison and returns the logged check ID.
- `src/client/modules/bud/Cash.jsx` offers schedule generation.
- `seeds/demo/index.js` forwards the baseline-only option.
- `seeds/demo/two-projects.js` stops before planning in the walk.
- `seeds/demo/bud.js` prepares the baseline inputs separately and skips existing project budgets.
- `scripts/fullstack_smoke.mjs` runs the walk and checks the configured sign-off roles.
- `scripts/budget-walk.mjs` exercises the API under the named reviewers.
- `tests/bud-generate.test.js` checks reconciliation from the schedule.
- `tests/bud-gate.test.js` includes the two PLAN decisions.
- `e2e/bud-home.spec.js` captures the dashboard.
- `e2e/bud-reports.spec.js` downloads the comparison and cash plan along with PDF and Excel.
- `e2e/bud-walk.spec.js` exercises return, correction and both approval cycles in the browser.

## Walk results

1. Prepared Step 11 records and baseline pricing with no budget. Kavitha N generated NH-44 from a preview with zero unrated resources. S-curve allocation reconciled. The lowest cumulative cash point was −₹9,62,203.34 in June 2025.
2. Sravani T and Venkat S approved. Lakshmi V returned the budget requesting the pile concrete rate basis. Kavitha reopened it, recorded the approved pack as the basis and phased it again. Cycle two went through all five reviewers including Mahesh R and Ravi S.
3. The incremental seed skipped NH-44. The ₹35,00,000.00 contingency draw required three approvers. NH44-B.03.002 moved from Above target to Below target and ₹1,04,00,000.00 remained.
4. Lakeview carried ₹131,40,00,000.00 at 12.19%. The pending BUD-0011 showed 11.38%. The ledger and WBS view agreed on ₹10,87,58,808.00 for LVR-A.03.004. The summary agreed with home. Contract GST was ₹26,64,00,000.00 and gross sale ₹174,64,00,000.00.
5. The ₹12 crore slab request was blocked. The ₹14.80 crore TMT request required Rev 1. The membrane was a new item.
6. The report tests checked Kavitha N, Ramesh P / Lakshmi V and Ravi S in the sign-off and the waiting stamp on Rev 1.
7. After Mahesh R and Ravi S approved, home and ledger moved to ₹132,59,98,000.00. The TMT check passed.
8. Adding the membrane at ₹4,95,800.00 created BUD-0012 Rev 2. Submission changed its check to waiting for revision.

## Review scope

The walk combines API assertions, browser actions and existing report tests. A separate API test recomputes the Step 9 cost using the approved estimate quantity and unit cost, and verifies ₹10,87,58,808.00 across all three sources. Project-scoped denial is tested on Budget routes and the Planning dashboard. The kit supplies home, register, workbench, approval, comparison and report controls. No separate pattern exception was identified. The supplied attachments did not include the Step 12 reference pictures, so pixel comparison was unavailable.

## Final checks

- Fresh migration and DB lint passed with 98 migrations and 260 tables. There is no erp:schema-diff script.
- The demo seed wrote 72,081 rows including audit, then zero on replay.
- The permission audit checked 836 method and path pairs, 34 roles and 182 permissions.
- Lint, type checking and production build passed. The bundler warned about module directives.
- All 62 migration checks and all 330 unit tests passed. The full-stack smoke walk passed with audit verification.
- All 447 distinct Playwright cases passed across the initial run, reruns and resumed desktop run. The offline photo test now waits for outstanding requests and passed on all three profiles. The browser suite includes route checks at 360, 390, 768 and 1280 px with enlarged text. The unit and Playwright phases ran separately.

## Screenshots

| View | 360 px | 390 px | 1280 px |
|---|---|---|---|
| Cash flow | [360](fresh-ui/12-bud/Cash%20flow-360.png) | — | [1280](fresh-ui/12-bud/Cash%20flow-1280.png) |
| Lines | [360](fresh-ui/12-bud/Lines-360.png) | — | [1280](fresh-ui/12-bud/Lines-1280.png) |
| Margin | [360](fresh-ui/12-bud/Margin-360.png) | — | [1280](fresh-ui/12-bud/Margin-1280.png) |
| Phasing | [360](fresh-ui/12-bud/Phasing-360.png) | — | [1280](fresh-ui/12-bud/Phasing-1280.png) |
| Resources | [360](fresh-ui/12-bud/Resources-360.png) | — | [1280](fresh-ui/12-bud/Resources-1280.png) |
| Versions | [360](fresh-ui/12-bud/Versions-360.png) | — | [1280](fresh-ui/12-bud/Versions-1280.png) |
| Views | [360](fresh-ui/12-bud/Views-360.png) | — | [1280](fresh-ui/12-bud/Views-1280.png) |
| alloc | [360](fresh-ui/12-bud/alloc-360.png) | — | [1280](fresh-ui/12-bud/alloc-1280.png) |
| approval | [360](fresh-ui/12-bud/approval-360.png) | — | [1280](fresh-ui/12-bud/approval-1280.png) |
| approved | — | [390](fresh-ui/12-bud/approved-390.png) | — |
| budget | [360](fresh-ui/12-bud/budget-360.png) | — | [1280](fresh-ui/12-bud/budget-1280.png) |
| budgets | [360](fresh-ui/12-bud/budgets-360.png) | — | [1280](fresh-ui/12-bud/budgets-1280.png) |
| change | [360](fresh-ui/12-bud/change-360.png) | — | [1280](fresh-ui/12-bud/change-1280.png) |
| changes | [360](fresh-ui/12-bud/changes-360.png) | — | [1280](fresh-ui/12-bud/changes-1280.png) |
| check-settings | [360](fresh-ui/12-bud/check-settings-360.png) | — | [1280](fresh-ui/12-bud/check-settings-1280.png) |
| compare | [360](fresh-ui/12-bud/compare-360.png) | — | [1280](fresh-ui/12-bud/compare-1280.png) |
| control | [360](fresh-ui/12-bud/control-360.png) | — | [1280](fresh-ui/12-bud/control-1280.png) |
| dept-budget | [360](fresh-ui/12-bud/dept-budget-360.png) | — | [1280](fresh-ui/12-bud/dept-budget-1280.png) |
| dept-budgets | [360](fresh-ui/12-bud/dept-budgets-360.png) | — | [1280](fresh-ui/12-bud/dept-budgets-1280.png) |
| dept-report | [360](fresh-ui/12-bud/dept-report-360.png) | — | [1280](fresh-ui/12-bud/dept-report-1280.png) |
| gate | [360](fresh-ui/12-bud/gate-360.png) | — | [1280](fresh-ui/12-bud/gate-1280.png) |
| generate | [360](fresh-ui/12-bud/generate-360.png) | — | [1280](fresh-ui/12-bud/generate-1280.png) |
| home | [360](fresh-ui/12-bud/home-360.png) | — | [1280](fresh-ui/12-bud/home-1280.png) |
| ledger | [360](fresh-ui/12-bud/ledger-360.png) | — | [1280](fresh-ui/12-bud/ledger-1280.png) |
| protocol | [360](fresh-ui/12-bud/protocol-360.png) | — | [1280](fresh-ui/12-bud/protocol-1280.png) |
| reports | [360](fresh-ui/12-bud/reports-360.png) | — | [1280](fresh-ui/12-bud/reports-1280.png) |
| revisions | [360](fresh-ui/12-bud/revisions-360.png) | — | [1280](fresh-ui/12-bud/revisions-1280.png) |

Visual approval: approved by the owner
