# Projects 121–124 · Owner review

## Back end

Two additive migrations bring the database to revision 93. The rollbacks preserve financial and approval history. The DLP and billing part views reuse the project registers.

| Migration | Change |
| --- | --- |
| `20261222153300_proj_commercial` | Adds commercial fields, client contracts, bills, cash activity, estimate staging, norms, WBS snapshots, navigation and contract flags. |
| `20261222155400_proj_allocations` | Adds split BOQ allocations and posted cost and revenue rows. |

| Table or view | What it holds |
| --- | --- |
| `proj_contracts` | Security rate and limit in basis points alongside the existing live terms. |
| `proj_defects` | End date, release percentage and state per part. |
| `proj_dlp_parts` | View over project defects. |
| `proj_payment_parts` | Display order, area in thousandths and unit rate in paise. |
| `proj_billing_parts` | View over payment parts. |
| `proj_payment_stages` | Parent, order, distribution units, value, progress, dates, proof and milestone reference. |
| `ctr_contracts` | Signed baseline reference and copied terms and contract fields. |
| `ctr_milestones` | Payment link, name, evidence, achievement date and billing date. |
| `bill_client_bills` | Certified client bill, reference, kind, date and gross value. |
| `bill_client_lines` | Claimed stage basis points or measured area and rounded amount. |
| `bill_deductions` | Separate bill amounts by kind, party and basis. |
| `fin_receipts` | Dated receipts by bill and project. |
| `fin_payments` | Dated payments with account head and group. |
| `fin_project_ledger` | Recognised project revenue and cost for P&L. |
| `proj_contract_versions` | Estimate identity, revision and unpriced item exclusion note. |
| `proj_boq_imports` | Maker-owned staged batches and resulting version. |
| `proj_boq_items` | Source item, analysis, section, rate, quantity, fixed WBS reference and mapping. |
| `proj_boq_line_norms` | Frozen quantities, waste and resource rates per imported item. |
| `proj_boq_lines` | Item, description, WBS code, section and parent on mapped lines. |
| `proj_boq_allocations` | Per-line WBS and site splits with shares and amounts. |
| `proj_wbs_details` | Weight, discipline and control account designation. |
| `proj_wbs_baselines` | Snapshot associated with the approval record. |
| `core_feature_flags` | Defaults for the two Contracts gates. |
| `ui_navigation_entries` | Money page, scoped ledger destinations and BOQ import permission. |

### Routes

Each route below requires a session, Projects scope and the listed permission. The estimate detail also requires cost access. Money masks restricted sections before returning them. Writes use the existing request replay and audit services.

| New route | Permission |
| --- | --- |
| `GET /api/v1/proj/projects/:id/terms` | `proj.baseline_pack.view` |
| `GET /api/v1/proj/projects/:id/terms/check` | `proj.baseline_pack.view` |
| `GET /api/v1/proj/projects/:id/dlp` | `proj.baseline_pack.view` |
| `PUT /api/v1/proj/projects/:id/dlp` | `proj.baseline_pack.edit` |
| `PATCH /api/v1/proj/baseline-packs/:id` | `proj.baseline_pack.edit` |
| `POST /api/v1/proj/baseline-packs/:id/amend` | `proj.baseline_pack.edit` |
| `GET /api/v1/proj/projects/:id/billing-basis` | `proj.baseline_pack.view` |
| `GET /api/v1/proj/projects/:id/payment-stages` | `proj.baseline_pack.view` |
| `GET /api/v1/proj/projects/:id/payment-stages/claimable` | `bill.control_tower.view` |
| `PUT /api/v1/proj/projects/:id/billing-basis` | `proj.baseline_pack.edit` |
| `PUT /api/v1/proj/projects/:id/payment-stages` | `proj.baseline_pack.edit` |
| `POST /api/v1/proj/payment-stages/:id/proof` | `proj.milestone.manage` |
| `GET /api/v1/ctr/contracts/prefill` | `ctr.contract.view` |
| `GET /api/v1/ctr/contracts` | `ctr.contract.view` |
| `POST /api/v1/ctr/contracts` | `ctr.contract.create` |
| `POST /api/v1/ctr/contracts/:id/milestones` | `ctr.milestone.manage` |
| `PATCH /api/v1/ctr/milestones/:id` | `ctr.milestone.manage` |
| `POST /api/v1/ctr/milestones/:id/achieve` | `ctr.milestone.achieve` |
| `GET /api/v1/ctr/bank-guarantees` | `ctr.bank_guarantee.view` |
| `GET /api/v1/ctr/securities/exposure` | `ctr.bank_guarantee.view` |
| `GET /api/v1/proj/projects/:id/money` | `proj.project.view` |
| `GET /api/v1/proj/money` | `proj.project.view` |
| `GET /api/v1/bill/advances` | `bill.advance.view` |
| `GET /api/v1/bill/retention` | `bill.retention.view` |
| `GET /api/v1/fin/project-pl` | `fin.pl.view` |
| `GET /api/v1/finance/project-pl` | `fin.pl.view` |
| `GET /api/v1/fin/project-accounts/trial-balance` | `fin.project_ledger.view` |
| `GET /api/v1/fin/receipts` | `fin.receipt.view` |
| `GET /api/v1/fin/payments` | `fin.payment.view` |
| `GET /api/v1/est/estimates/:id` | `est.estimate.view` |
| `POST /api/v1/proj/versions/import-from-estimate` | `proj.boq.import` |
| `POST /api/v1/proj/projects/:id/wbs/from-boq` | `proj.wbs.manage` |
| `POST /api/v1/proj/wbs/normalise` | `proj.wbs.manage` |
| `POST /api/v1/proj/wbs/baseline` | `proj.wbs.manage` |
| `POST /api/v1/proj/wbs-changes` | `proj.wbs.manage` |
| `GET /api/v1/proj/versions/:id/unmapped` | `proj.version.view` |
| `PUT /api/v1/proj/boq-lines/:id/mapping` | `proj.boq.map` |
| `POST /api/v1/proj/versions/:id/mapping/bulk` | `proj.boq.map` |

| Extended route | Change |
| --- | --- |
| `GET /api/v1/proj/home` | Terms needing review, claimable amount and stages completed this month. |
| `GET /api/v1/proj/projects/:id` | Permission-filtered summary with BOQ versions, WBS and pack status. |
| `POST /api/v1/proj/projects` | Creates the billing schedule with the draft. |
| `PATCH /api/v1/proj/projects/:id` | Validates draft part totals, parent groups and stage weights. |
| `GET /api/v1/proj/projects/:id/setup-check` | Includes stage errors in activation checks. |
| `POST /api/v1/proj/baseline-packs` | Creates a commercial pack from a frozen contract BOQ. |
| `POST /api/v1/proj/versions/import` | Supports staged preview and commit. |
| `GET /api/v1/proj/version` | Exposes item references, allocations and unmapped lines. |
| `POST /api/v1/proj/version` | Checks maker and mapping before workflow submission. |
| `GET /api/v1/proj/wbs` | Adds per-node share, value, hierarchy and available versions. |
| `POST /api/v1/proj/wbs` | Checks supplied code, hierarchy, discipline and baseline lock. |
| `PATCH /api/v1/proj/milestones/:id` | Verifies stage date, progress, note and uploaded proof. |
| `GET /api/v1/bill/control-tower` | Includes certified bill totals, receipts, balances and monthly values. |

### Controls and accounting

The existing `ff.proj.p1004`, `ff.proj.p1001` and `ff.proj.boq` gates cover Projects, contract setup and BOQ work. Estimates retain `ff.est.p0901`. Client contracts and guarantee exposure use `ff.ctr.p2101` and `ff.ctr.p2102`. The permission baseline lists each role grant. The existing record files API accepts `CLAUSE_PHOTO` on approved packs and stage evidence on the project milestone.

The existing `PROJ_PACK`, `PROJ_VERSION` and `PROJ_CHANGE` workflows retain approval history. A signed terms change creates a new pack and checks its predecessor at final approval. WBS changes after baseline are submitted in batches of at most 200 operations. An estimate import checks both the estimate and its workflow and reads rates and norms on the server.

Milestone completion emits `proj.milestone.achieved`. The billing transaction emits `bill.client.certified` and uses the existing milestone withholding service. The demo posts `fin.receipt.posted` and `fin.payment.posted` through the Accounts queue. Stage and area claims are server-side billing operations. Client bill entry screens belong to Step 22.

### Server tests

All 25 Projects tests passed across the nine server test files. The new cases check draft and signed terms, the final approval chain, DLP dates, guarantee exposure, cash balances, access restrictions, scoped ledgers, approved import, frozen norms, allocations, repeat groups, paise rounding, proof requirements, partial claims and milestone withholding. The demo setup test also passed with the exact achieved values for both projects.

The repository-wide Node phase of `npm test` logged 303 passes, four HR test failures in setup, and two cleanup errors when the test server had not started. During that run, validation required answer text on an existing signed NH-44 point that had only a status. Validation now requires the text when a point is newly answered. Both affected files, `tests/hr-home.test.js` and `tests/hr-leave-cover.test.js`, passed on rerun with four tests and no cleanup errors. The full command was not repeated end to end. Playwright ran separately as described below.

The implementation is in commit `f79095b` on `projects-121-124`. The review archive includes a code patch against `dba1cbd`, the report, the offline gallery and the individual images.

## What to check

| Demo as of 18 Dec 2026 | Lakeview | NH-44 |
| --- | ---: | ---: |
| Performance guarantee | ₹7,40,00,000.00 | ₹2,58,00,000.00 |
| Cash received | ₹77,52,00,000.00 | ₹30,00,00,000.00 |
| Cash paid | ₹68,30,00,000.00 | ₹27,85,00,000.00 |
| Net cash | ₹9,22,00,000.00 | ₹2,15,00,000.00 |
| Achieved stage value | ₹67,48,80,000.00 | ₹34,14,20,000.00 |
| Claimable against stages | ₹67,48,80,000.00 | ₹4,90,20,000.00 |

NH-44 flags the guarantee ending 92 days before completion. Its certified stage claims total ₹29,24,00,000.00. Lakeview has an opening RA bill with no allocations to stages. Its stage claim display remains blank until a linked claim exists. Both projects have dated opening entries. Unallocated payments appear under Other and P&L reports zero with a Finance notice until ledger entries exist. Missing WBS links are listed for review.

The demo estimate EST-0012 remains in review. The six priced items and approved workflow used for the import test exist only in isolated test data. Existing signed demo schedules are preserved. The screenshots use a fresh database. The 390 px billing capture follows the first mobile proof submission.

## Files

| File | Change |
| --- | --- |
| `docs/erp/DB_CHANGES.md` | Documents the two migrations and rollback behaviour. |
| `docs/erp/FLAGS.md` | Lists the client contract and guarantee gates. |
| `docs/erp/PERMISSION_BASELINE.json` | Defines 14 role grants for commercial work, billing and accounts. |
| `e2e/proj-billing.spec.js` | Checks both schedules, proof upload, contract preview and hidden actions. |
| `e2e/proj-boq-wbs.spec.js` | Imports six items and checks mapping, search and WBS access. |
| `e2e/proj-commercial.js` | Shares the review date, control lookup and capture routine. |
| `e2e/proj-home.spec.js` | Checks the new dashboard totals across project selections. |
| `e2e/proj-money.spec.js` | Verifies net cash, periods, ledger navigation and restricted values. |
| `e2e/proj-setup.spec.js` | Checks template access at step three. |
| `e2e/proj-terms.spec.js` | Exercises signed amendments and the draft question and answer cycle. |
| `migrations/20261222153300_proj_commercial.down.sql` | Removes navigation and feature defaults while preserving history. |
| `migrations/20261222153300_proj_commercial.up.sql` | Creates the contract, bill, cash, import and schedule storage. |
| `migrations/20261222155400_proj_allocations.down.sql` | Keeps allocation records and ledger balances. |
| `migrations/20261222155400_proj_allocations.up.sql` | Adds indexed WBS splits and recognised project entries. |
| `seeds/demo/proj-billing.js` | Seeds mixed schedules, achieved milestones, bills, receipts and payments. |
| `seeds/demo/proj-setup.js` | Provides part and stage clauses during initial setup. |
| `seeds/demo/proj.js` | Routes pack approval through the workflow protocol. |
| `seeds/demo/two-projects.js` | Runs commercial seeding after project setup. |
| `src/client/modules/proj/Billing.jsx` | Adds templates, groups, percentages, evidence capture, handoff and claims. |
| `src/client/modules/proj/Boq.jsx` | Offers the new source alongside manual import. |
| `src/client/modules/proj/Editor.jsx` | Allows WBS code and discipline entry. |
| `src/client/modules/proj/Inputs.jsx` | Supports additional commercial information and protects project fields. |
| `src/client/modules/proj/Money.jsx` | Displays balances, movements, security positions and ledger views. |
| `src/client/modules/proj/PaymentTerms.jsx` | Shows sources, checks, changes, photos and open questions. |
| `src/client/modules/proj/Summary.jsx` | Connects payment terms, money, billing basis and WBS actions. |
| `src/client/modules/proj/Wbs.jsx` | Adds import steps, hierarchy creation, mapping, search and code copying. |
| `src/client/modules/proj/Wizard.jsx` | Opens the billing schedule editor during setup. |
| `src/client/modules/proj/Workspace.jsx` | Connects project worklists with the new WBS and mapping actions. |
| `src/client/modules/proj/billingBasis.js` | Prices stage trees, repeats groups and reconciles rounding and claims. |
| `src/client/modules/proj/commercial.css` | Styles responsive cards, stages, chart bars and actions. |
| `src/client/modules/proj/contractTerms.js` | Resolves commercial sources, validity and DLP dates and splits long schedules. |
| `src/client/modules/proj/home/homeConfig.js` | Adds review and claim tiles. |
| `src/client/modules/proj/index.js` | Registers the lazy money and ledger pages. |
| `src/client/modules/proj/labels.js` | Adds Telugu translations. |
| `src/client/modules/proj/ledgers.js` | Shares page paths, rights and services for ledger links. |
| `src/client/platform/workdesk/RecordFiles.jsx` | Accepts the clause title for a baseline photo. |
| `src/server/modules/core/flags.js` | Registers the two Contracts switches. |
| `src/server/modules/proj/billing.js` | Validates achievement proof, calculates claims and certifies stage and area bill lines. |
| `src/server/modules/proj/boqFromEstimate.js` | Verifies approvals, stages imports, freezes norms and maps or baselines WBS nodes. |
| `src/server/modules/proj/commercial.js` | Resolves active terms, stores amendments and transfers contract milestones. |
| `src/server/modules/proj/commercialRoutes.js` | Authorises and dispatches new scoped API operations. |
| `src/server/modules/proj/contracts.js` | Extends the summary, billing totals, import and milestone writes. |
| `src/server/modules/proj/home.js` | Aggregates accessible checks, achieved stages and unclaimed amounts. |
| `src/server/modules/proj/index.js` | Registers the additional tables. |
| `src/server/modules/proj/milestones.js` | Preserves signed terms while updating the live milestone schedule. |
| `src/server/modules/proj/money.js` | Calculates scoped periods, 12 monthly totals, account groups and P&L. |
| `src/server/modules/proj/provision.js` | Registers workflow decisions, maker permissions and clause photo access. |
| `src/server/modules/proj/reads.js` | Returns WBS totals, assignments, version lines and edit rights. |
| `src/server/modules/proj/routes.js` | Mounts commercial routes within the existing replay handling. |
| `src/server/modules/proj/service.js` | Protects baselines and imported versions and checks node relationships. |
| `src/server/modules/proj/setup.js` | Stores DLP and stage details and checks nested schedules. |
| `src/server/platform/db/index.js` | Reapplies retained SQLite columns safely after rollback. |
| `src/shared/projectPages.js` | Adds the Money page and updates the BOQ import right. |
| `tests/demo-two-projects.test.js` | Checks part totals and achieved amounts in both projects. |
| `tests/foundation-start.test.js` | Checks revision 93, flag policy and seed audit counts. |
| `tests/helpers/approvedEstimate.js` | Creates an isolated, approved six-item test estimate. |
| `tests/proj-billing-basis.test.js` | Verifies templates, rounding, stage claims, proof and client handoff. |
| `tests/proj-boq-from-estimate.test.js` | Checks rates, norms, chunking, fixed codes and allocations. |
| `tests/proj-home.test.js` | Checks the expanded Projects dashboard contract. |
| `tests/proj-milestones.test.js` | Verifies that live milestone changes leave the signed snapshot intact. |
| `tests/proj-money.test.js` | Confirms project filtering, period totals, grouping and redaction. |
| `tests/proj-payment-terms.test.js` | Covers clause checks, DLP, exposure and the approval chain. |

## Verification

| Check | Result |
| --- | --- |
| Migrate and demo replay | 93 migrations. The fresh demo wrote 65,115 rows including audit, then zero on the second run. |
| Migration checks | 61 passed, including rollback, reapplication and seed audit. |
| Database lint | 243 tables checked. |
| Permission audit | 764 registered method and path pairs, 34 roles and 164 permissions. |
| Lint and type check | Passed. |
| Production build and bundle budget | Passed. Largest JavaScript chunk measured 408,846 bytes against 500,000. |
| Projects route check | 12 new and 21 existing browser cases passed on mobile, tablet and desktop. The mobile cases test 360 and 390 px. |
| Shared layout | All 6 compact and shell checks passed against compiled entries after the development server timed out. |
| Development smoke check | Chromium loaded the app. Both the web page and the API health endpoint responded successfully. |

The route checks use Playwright against Express with isolated copies of a seeded SQLite database and the compiled client. The shared layout checks use the built login page and shell demo. The browser scope covers Projects and the shared shell. Other modules' browser suites were outside this run. The review captures use the widths below with overflow checks, minimum touch targets and an XL text pass.

## Screen review

| Screen | Small phone | Phone | Tablet | Desktop |
| --- | --- | --- | --- | --- |
| Payment terms | [360](fresh-ui/11-proj/121-terms-360.png) | [390](fresh-ui/11-proj/121-terms-390.png) | [768](fresh-ui/11-proj/121-terms-768.png) | [1280](fresh-ui/11-proj/121-terms-1280.png) |
| Amendment request | [360](fresh-ui/11-proj/121-amend-360.png) | [390](fresh-ui/11-proj/121-amend-390.png) | [768](fresh-ui/11-proj/121-amend-768.png) | [1280](fresh-ui/11-proj/121-amend-1280.png) |
| Money in and out | [360](fresh-ui/11-proj/122-money-360.png) | [390](fresh-ui/11-proj/122-money-390.png) | [768](fresh-ui/11-proj/122-money-768.png) | [1280](fresh-ui/11-proj/122-money-1280.png) |
| Payments ledger | [360](fresh-ui/11-proj/122-ledger-360.png) | [390](fresh-ui/11-proj/122-ledger-390.png) | [768](fresh-ui/11-proj/122-ledger-768.png) | [1280](fresh-ui/11-proj/122-ledger-1280.png) |
| Estimate import | [360](fresh-ui/11-proj/123-estimate-360.png) | [390](fresh-ui/11-proj/123-estimate-390.png) | [768](fresh-ui/11-proj/123-estimate-768.png) | [1280](fresh-ui/11-proj/123-estimate-1280.png) |
| Create WBS | [360](fresh-ui/11-proj/123-create-360.png) | [390](fresh-ui/11-proj/123-create-390.png) | [768](fresh-ui/11-proj/123-create-768.png) | [1280](fresh-ui/11-proj/123-create-1280.png) |
| WBS by code | [360](fresh-ui/11-proj/123-wbs-360.png) | [390](fresh-ui/11-proj/123-wbs-390.png) | [768](fresh-ui/11-proj/123-wbs-768.png) | [1280](fresh-ui/11-proj/123-wbs-1280.png) |
| Lakeview billing basis | [360](fresh-ui/11-proj/124-billing-360.png) | [390](fresh-ui/11-proj/124-billing-390.png) | [768](fresh-ui/11-proj/124-billing-768.png) | [1280](fresh-ui/11-proj/124-billing-1280.png) |
| NH-44 stage payments | [360](fresh-ui/11-proj/124-bridge-360.png) | [390](fresh-ui/11-proj/124-bridge-390.png) | [768](fresh-ui/11-proj/124-bridge-768.png) | [1280](fresh-ui/11-proj/124-bridge-1280.png) |
| Contract handoff | [360](fresh-ui/11-proj/124-handoff-360.png) | [390](fresh-ui/11-proj/124-handoff-390.png) | [768](fresh-ui/11-proj/124-handoff-768.png) | [1280](fresh-ui/11-proj/124-handoff-1280.png) |

Visual approval: pending with the owner
