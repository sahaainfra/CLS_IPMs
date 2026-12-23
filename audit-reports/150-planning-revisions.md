# Planning 150 · Baseline revisions

## Back end

### Storage

The existing schema supports this change. No migration was added. Migration 20261218170000 supplies the shared revision register and 20261223150000 supplies Planning documents.

| Existing table | Use |
| --- | --- |
| `plan_documents` | Keep the baseline number, approval state, completion, schedule ID, parent, reason, summary, letter reference, milestone overrides and integer-paise impact. Derive `is_current` from approval state. |
| `core_revisions` | Register `plan.baseline`, its parent and its workflow. Each project has one active programme across weekly updates. The partial indexes enforce one open and one in-force revision per series. |
| `core_revision_lines` | Capture activity changes and reconstruct dated snapshots across revisions. |
| `core_revision_reasons` | Reuse the existing reason codes for the five Planning kinds. |
| `wf_instances` | Carry the calculated impact into submission and refresh it on resubmission. |
| `plan_activities` | Read activity and milestone dates for each approved schedule version. |
| `proj_contracts` | Read damages rates, intervals and caps. |
| `proj_projects` | Read contract value and project dates. |
| `bud_documents` | Select the budget in force at submission. |
| `proj_milestones` | Match payment-linked milestones to the programme. |
| `proj_milestone_payments` | Use the fixed payment or its share of the contract value. |
| `ctr_milestones` | Supply the linked contract amount when needed. |

### HTTP routes

All paths below follow `/api/v1`. Every Planning request requires schedule access to the project. The existing `ff.plan.p1303` switch covers baselines. Read access uses `plan.baseline.view`. The new `plan.baseline.create` permission is assigned to PLAN and PCMGR. Changes to an open record require its maker and current version.

| Method and path | Behaviour |
| --- | --- |
| `GET /plan/baselines` | Return the timeline, approved and pending plans, authorised costs, people and actions. |
| `GET /plan/baselines/compare` | Compare document IDs in `a` and `b`, with `by=milestone` or `by=activity` and server-side `only` filters. |
| `POST /plan/baselines/preview` | Validate a proposed revision and preview its dates, changes and costs without creating a baseline. |
| `POST /plan/baselines` | Create one draft with a fresh document number and frozen activity data. |
| `POST /plan/baselines/amend` | Recapture the maker’s draft or returned revision. |
| `POST /plan/baselines/submit` | Calculate costs on the server, persist them and start or resume approval. |
| `POST /plan/baselines/withdraw` | Withdraw through the approval protocol when allowed. |
| `POST /plan/baselines/cancel` | Cancel a draft or close a returned workflow. |
| `GET /plan/variance` | Compare forecast against the approved plan or use `previewId` to review a saved proposal. |
| `GET /plan/home` | Derive milestone risk from the approved snapshot. |
| `GET /plan/schedules` | Distinguish weekly versions from approved baseline numbers. |
| `GET /plan/gantt` | Show the active baseline and approval status. |
| `GET /plan/milestones` | Return the approved dates and revision banner. |
| `GET /plan/schedules/:id/milestones` | Use the same baseline-aware milestone reader for an individual schedule. |
| `POST /core/files` | Allow scoped evidence uploads for approved baselines. |
| `POST /core/record-files` | Accept only PROOF links after approval. |
| `DELETE /core/record-files/:linkId` | Keep approved evidence immutable. |
| `POST /core/report-signoffs` | Validate baseline, variance and comparison exports against current data. |
| `POST /workflow/tasks/:id/act` | Apply decisions through the shared workflow, supersede the previous plan on final approval and publish the revision event. |

## Server tests

* Both tests in `tests/plan-revision.test.js` passed. They cover both comparison directions, nonadjacent revisions, changed activity codes, correct milestone identity, a fresh Rev 0 after cancellation, duplicate and stale writes, return, amendment, withdrawal, resubmission and supersession.
* The tests check both stored figures and workflow context, including an attempt to submit client-supplied money. They also check access denials, hidden amounts, feature isolation, disabled routes and a stale export request.
* All 11 file tests passed. Approved baseline PROOF uploads succeed, another project cannot read them, other link kinds are blocked and existing evidence cannot be removed.
* `npm test` passed 342 unit tests and 6 compact layout and shell visual browser tests. The browser phase used the built shell and a single worker.

## Behaviour checked

| Programme | Result |
| --- | --- |
| Lakeview | Rev 0 Original is superseded. Rev 1 Re-sequencing took effect on 14 Nov 2026. M-15 moved from 18 Jan 2027 to 28 Dec 2026, 21 days earlier. Completion stays at 30 Sep 2027. |
| NH-44 | Rev 0 remains in force while Lakshmi V reviews the 45-day Rev 1 time extension. Completion moves from 31 Dec 2027 to 14 Feb 2028. M-13 moves from 31 Mar to 15 May 2027 and M-16 from 31 Aug to 15 Oct 2027. |
| NH-44 financial impact | At the seeded forecast, 33 days of damages are avoided, saving ₹1,41,90,000.00. The extra 45 days cost ₹25,08,196.72 in overhead. The M-13 payment of ₹1,07,50,000.00 moves with the milestone. |

The calculation uses the difference between capped damages before and after the change. Overhead uses the current budget’s overhead lines spread over the project term on a 30-day-month basis. This gives 915 budget days for NH-44, matching the demo’s 30.5 months. A missing payment amount stays unspecified. The figures describe the proposal and create no accounting entry.

## Checks

| Check | Result |
| --- | --- |
| `npm run migrate` | Passed on a clean SQLite database, 100 migrations. |
| `npm run erp:migration-check` | 64 passed. |
| `npm run erp:db-lint` | 262 tables checked. |
| `npm run erp:permission-audit` | 880 method and path pairs, 34 roles and 198 permissions. |
| `npm run seed:demo` twice | Fresh install wrote 72,761 rows including audit, then 0. The previous demo wrote 548 on upgrade, then 0. |
| `npm run build` and `npm run erp:bundle-budget` | Passed. |
| `npm run lint` and `npm run typecheck` | Both passed. |
| `npm run erp:route-check` | All 21 Planning checks passed with isolated copies of the migrated and seeded database and a production build. |
| `npx playwright test e2e/plan-revisions.spec.js` | Passed on mobile, tablet and desktop with the repository’s own build and seed fixture. Verified phone draft creation, PDF download, workbook data and sign-off labels. |
| Additional Playwright checks | 12 passed across Planning edits and revisions and Budget comparisons and revisions, including the shared banner. |
| Health | Both application and database reported ok through port 5186. |

Browser coverage was scoped to the changed modules and shared layout. The tests used the real Express API. Across 360, 390, 768 and 1280 px the layout checks covered horizontal overflow and 44 px touch targets at normal and XL text sizes. The supplied brief referenced design pictures that were not included. The screens use the existing workdesk and shared tokens.

## Screenshots

The downloadable gallery contains all 40 images. Each image was decoded and checked at its original width.

| View | Phone | Phone | Tablet | Desktop |
| --- | --- | --- | --- | --- |
| Lakeview · Revision history | [360 px](fresh-ui/150/history-360.png) | [390 px](fresh-ui/150/history-390.png) | [768 px](fresh-ui/150/history-768.png) | [1280 px](fresh-ui/150/history-1280.png) |
| Lakeview · Lift shaft handover | [360 px](fresh-ui/150/compare-lakeview-360.png) | [390 px](fresh-ui/150/compare-lakeview-390.png) | [768 px](fresh-ui/150/compare-lakeview-768.png) | [1280 px](fresh-ui/150/compare-lakeview-1280.png) |
| NH-44 · Cost of a 45-day extension | [360 px](fresh-ui/150/eot-360.png) | [390 px](fresh-ui/150/eot-390.png) | [768 px](fresh-ui/150/eot-768.png) | [1280 px](fresh-ui/150/eot-1280.png) |
| NH-44 · Revised milestones | [360 px](fresh-ui/150/compare-bridge-360.png) | [390 px](fresh-ui/150/compare-bridge-390.png) | [768 px](fresh-ui/150/compare-bridge-768.png) | [1280 px](fresh-ui/150/compare-bridge-1280.png) |
| Lakeview · Revise baseline | [360 px](fresh-ui/150/revise-360.png) | [390 px](fresh-ui/150/revise-390.png) | [768 px](fresh-ui/150/revise-768.png) | [1280 px](fresh-ui/150/revise-1280.png) |
| Lakeview · Preview changes | [360 px](fresh-ui/150/preview-360.png) | [390 px](fresh-ui/150/preview-390.png) | [768 px](fresh-ui/150/preview-768.png) | [1280 px](fresh-ui/150/preview-1280.png) |
| Schedules | [360 px](fresh-ui/150/schedules-360.png) | [390 px](fresh-ui/150/schedules-390.png) | [768 px](fresh-ui/150/schedules-768.png) | [1280 px](fresh-ui/150/schedules-1280.png) |
| Gantt Planner | [360 px](fresh-ui/150/gantt-360.png) | [390 px](fresh-ui/150/gantt-390.png) | [768 px](fresh-ui/150/gantt-768.png) | [1280 px](fresh-ui/150/gantt-1280.png) |
| Milestones | [360 px](fresh-ui/150/milestones-360.png) | [390 px](fresh-ui/150/milestones-390.png) | [768 px](fresh-ui/150/milestones-768.png) | [1280 px](fresh-ui/150/milestones-1280.png) |
| Variance and Quality | [360 px](fresh-ui/150/variance-360.png) | [390 px](fresh-ui/150/variance-390.png) | [768 px](fresh-ui/150/variance-768.png) | [1280 px](fresh-ui/150/variance-1280.png) |

## Changed files

| File | Change |
| --- | --- |
| `docs/erp/FLAGS.md` | Document baseline revision mode under the existing Planning flag. |
| `docs/erp/PERMISSION_BASELINE.json` | Give planners and project controls managers the baseline creation right. |
| `seeds/demo/plan.js` | Set the two demo histories, adopt earlier seed records and calculate costs through submission. |
| `src/server/modules/plan/revisions.js` | Capture the approved programme, reconstruct changes, price extensions and enforce the revision lifecycle. |
| `src/server/modules/plan/service.js` | Synchronise Planning decisions with the revision register and allow evidence on approved baselines. |
| `src/server/modules/plan/index.js` | Register revision endpoints and scope comparisons to the requested project. |
| `src/server/modules/plan/routes.js` | Handle revision reads and writes and use the in-force snapshot for variance. |
| `src/server/modules/plan/home.js` | Apply snapshot dates and access checks to Planning home. |
| `src/server/modules/core/reports.js` | Validate project, document, versions, filters and row counts for Planning sign-offs. |
| `src/server/platform/workflow/service.js` | Carry baseline figures at submission and refresh the context for a returned plan. |
| `src/client/platform/revision/labels.js` | Share labels and open states, preserving Budget numbering. |
| `src/client/platform/revision/RevisionBanner.jsx` | Share the active and pending banner with Budget. |
| `src/client/modules/bud/RevisionTools.jsx` | Render Budget through the shared component. |
| `src/client/modules/bud/revisions.js` | Keep the existing Budget imports available. |
| `src/client/modules/plan/Baselines.jsx` | Add revision entry, preview, timeline, proof, workflow, comparison and print actions. |
| `src/client/modules/plan/Pages.jsx` | Connect the banner, baseline desk and variance exports to existing pages. |
| `src/client/modules/plan/pages.css` | Lay out the timeline, comparison grid, mobile cards and entry sheet. |
| `src/shared/i18n/locales/te/plan.js` | Add Telugu labels for revision controls and cost fields. |
| `tests/plan-revision.test.js` | Exercise permissions, timing, costs, replay, correction, approval and frozen history. |
| `tests/foundation-start.test.js` | Account for the added audited demo revisions in the seed total. |
| `tests/foundation-files.test.js` | Check approved proof access, rejected kinds and immutable links. |
| `e2e/plan-revisions.spec.js` | Exercise both projects, mobile draft entry, exports and the four viewport widths. |
| `audit-reports/fresh-ui/150/` | 40 screenshots linked above. |

Visual approval: pending with the owner
