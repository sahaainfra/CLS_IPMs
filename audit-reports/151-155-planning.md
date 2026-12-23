# Planning 151–155 · Approvals, materials, site proof and reports

## Server changes

Migration `20261224140000_planning_delivery` adds the delivery tables, menu entries, Quality purpose and provisional sign-off chains. Its down script hides the new pages and retains the records. The API paths below are relative to `/api/v1`.

| Server change | Migration | Route | Verification | Result |
| --- | --- | --- | --- | --- |
| Project activity code mask and BOQ generation | 20261224120000 | POST /plan/generate | plan-wbs-code, planningStart | Pass |
| Contract and project milestone links and forecast write-back | 20261224120000 | POST /plan/schedules/calculate | plan-milestones, planningStart | Pass |
| Project milestone evidence after achievement | 20261218180000, 20261222113800 | POST /core/record-files | foundation-files | Pass |
| Activity and constraint attachments | 20261218180000, 20261223150000 | POST /core/files and /core/record-files | foundation-files | Pass |
| Baseline money context and proof after approval | 20261223150000 | POST /plan/baselines/submit | plan-revision, foundation-files | Pass |
| Maker role and designation, conditional Finance and earlier-step returns | 20261218160000, 20261223150000 | GET /workflow/protocol and POST /workflow/tasks/:id/act | plan-protocol, planningReview | Pass |
| Item and quantity checks at PLAN and ALLOC | 20261223140000 | POST /bud/check | bud-gate, plan-gate | Pass |
| Resource and budget gate storage | 20261224140000 | GET and PUT /plan/activities/:id/resources | plan-gate, planningStart | Pass |
| Monthly loading over activity dates | 20261224140000 | GET /plan/schedules/:id/loading?by=month | plan-gate | Pass |
| Schedule phasing | 20261223130000, 20261224140000 | POST /bud/budgets/:id/phasing/generate | bud-generate | Pass |
| Monthly plan snapshots and approval | 20261224140000 | GET and POST /plan/material-plan | plan-gate | Pass |
| Activity selection and weekly attachment target | 20261223150000 | GET /plan/photos | plan-photos | Pass |
| Site photo purpose, timestamp, GPS and activity code | 20261218180000, 20261224140000 | GET /core/photos | plan-photo-stamp, planningReview | Pass |
| Permission-filtered report catalogue and tiles | 20261224140000 | GET /plan/reports | plan-reports | Pass |
| 21 named reports with rows, columns and totals | 20261224140000 | GET /plan/reports/:key | plan-reports | Pass |
| Programme print source | 20261224140000 | GET /plan/schedules/:id/print | plan-reports | Pass |
| Approval history, download validation and logging | 20261219080000, 20261224140000 | POST /core/report-signoffs | planningReview, plan-reports | Pass |

### Storage and access

- `plan_resources` stores activity, resource kind, item, quantity in thousandths, unit, delivery month, prior reservations and gate detail.
- `plan_material_plans` records month, schedule edition, budget revision, project, document number and state.
- `plan_material_lines` preserves WBS, item, quantity, unit, amount and remaining budget in paise, plus the gate decision.
- `bud_checks` records writes. Read-only previews do not add ledger entries.
- `wf_instances` keeps the maker, cycle and submitted financial context. The active schedule and baseline definitions already contain the requested Step 13 conditions.
- `core_file_meta` stores activity code, purpose, timestamp and optional GPS. Activity ID and WBS filters resolve through the same company's project activities.
- `core_photo_purposes` adds QUALITY alongside PROGRESS, MILESTONE and DELAY.
- `core_record_files` links evidence to records under existing project and attachment rights.
- `core_signoff_chains` adds plan, weekly and delay. Report downloads recheck the source rows, digest and document identity.
- `ui_navigation_entries` adds material plan, photographs and Planning reports. These reuse existing permissions and flags. No new role grants or accounting postings are required.

## Walk results and decisions

1. The first isolated database was seeded through Budget. Planning setup installed the masks, locations and definitions before document generation. Prasad imported milestone codes and generated eight pier activities from NH44-B.04.001. The resource check passed, calculation linked M-13 and the server returned 22 days late, At risk and ₹1,07,50,000.00 payment exposure.
2. Sravani and Venkat approved the schedule. Rev 0 skipped Finance. Mahesh issued final approval. Running the Planning seed preserved the existing NH-44 programme.
3. A separate fresh demo database supplied BL/00004 because the first database correctly skipped NH-44. The submitted EOT shows ₹1,41,90,000.00 LD saved and ₹25,08,196.72 overhead. Lakshmi requested the client acknowledgement. Prasad attached it and resubmitted. Cycle 3 went through Sravani, Venkat, Lakshmi and Mahesh. The forecast is 2 Feb 2028, twelve days before 14 Feb 2028.
4. The January delivery month is explicit for demo resources whose activities start in December. Prior reservations leave 1,660 m³ before the 412 m³ request and 22 MT before the 46.8 MT request. The APP membrane has no approved item. Draft excludes blocked rows. The two NH-44 rows pass. The Step 12 revision form respects existing maker rights and the open revision lock.
5. The walk created the next weekly plan from ready tasks and recorded three tasks in the open week. A GPS-tagged proof was found by activity. The browser test captured a stamped Slab 11 image and checked the weekly link.
6. The brief lists 21 distinct reports under a heading of 20. All named reports are included. The NH-44 milestone report groups 30 payment components under two parent stages alongside seven milestones. The EOT pack has 15 evidence items. The waiting export has blank sign-off boxes. After approval the signed download shows Prasad N, Venkat S and Lakshmi V, and Mahesh R.
7. The original design PNGs were unavailable, so a side-by-side comparison was not possible. The demo photos are existing synthetic illustrations. The screens use the repository workdesk, standard report table, record sheets, phone action bar and five-slot shell.

## Verification

- Lint, typecheck and production build passed. Vite reported module directive warnings.
- Database migration and lint passed on 265 tables. Fresh demo seeding wrote 72,794 rows including audit entries, then zero. Upgrading an older demo wrote 231 rows, then zero.
- The permission audit covered 889 method and path pairs, 34 roles and 198 permissions. Tests cover server-side 403 responses and rejection of an outdated report digest.
- The two phases of `npm test` ran separately. The unit phase passed 351 tests, including the foundation migration suite. The separate Finance return to PM test passed as well.
- All eight full-stack smoke walks passed with audit checks. Both Planning walks passed again on the final server logic. Schedule and original baseline approvals used the API. The phone tests covered Rev 1 approvals, offline recording of three tasks and photo capture in separate sessions. The return, attachment and cycle 3 sequence ran through the API.
- The NH-44 contract sets daily LD at 0.05% of ₹86,00,00,000.00, or ₹4,30,000.00 per day. The milestone register shows Lakeview M-14 on 22 Dec 2026, NH-44 M-13 on 31 Mar 2027 and M-20 on 31 Dec 2027. The WBS test verified ₹10,87,58,808.00 for LVR-A.03.004.
- Playwright passed 476 of 477 tests in the full run. The mobile approval test initially showed the original contract date after Rev 1. It passed in the fresh 12-test mobile Planning run and again with `npx playwright test --last-failed`. Tablet and desktop passed on the full run. The suite includes the route checks and all Planning specs, covering 360, 390, 768 and 1280 px, touch sizes, overflow and XL text.
- The expanded six-download test passed on all three browser projects. The screenshots below use the named widths and extend the viewport height to keep fixed navigation clear of the records.
- GPS entries provide coordinates and a link to OpenStreetMap. No embedded map or location QR selection was added. Some labels remain in English in Telugu mode.

## Changed files

- `docs/erp/DB_CHANGES.md` — Document the additive migration.
- `docs/erp/FLAGS.md` — Identify shared switches and required rights.
- `e2e/admin-checks.js` — Check 18 sign-off definitions.
- `e2e/core-pages.spec.js` — Check the three additional chain names in Print settings.
- `e2e/frame-review.js` — Verify the test OTP when a login requests one.
- `e2e/personal-fixture.js` — Allow a test delivery callback.
- `e2e/two-projects-fixture.js` — Pass the optional OTP provider to login.
- `e2e/plan-delivery.js` — Run isolated Planning sessions at all four sizes.
- `e2e/plan-protocol.spec.js` — Approve the EOT as Finance and Director.
- `e2e/plan-material-plan.spec.js` — Verify the five January rows and the New item sheet.
- `e2e/plan-photos.spec.js` — Capture Slab 11 and reopen the proof.
- `e2e/plan-reports.spec.js` — Verify six downloads including milestone PDF and Excel, programme PDF, comparison Excel, material plan PDF and revision register Excel.
- `scripts/fullstack_smoke.mjs` — Run both Planning scenarios before existing checks.
- `scripts/planning-walk.mjs` — Exercise real logins, documents, decisions, attachments and reports.
- `scripts/permission-audit.mjs` — Include the three report chains in the audit.
- `seeds/demo/index.js` — Forward the option to stop before Planning.
- `seeds/demo/two-projects.js` — Stop the first walk after Budget.
- `seeds/demo/plan.js` — Separate setup, add January resources and classify synthetic evidence.
- `migrations/20261224140000_planning_delivery.up.sql` — Create delivery storage, indexes and registrations.
- `migrations/20261224140000_planning_delivery.down.sql` — Hide the navigation entries without deleting history.
- `src/server/modules/plan/service.js` — Register evidence targets and material approval, preserve photo facts and refresh delay context.
- `src/server/modules/plan/field.js` — Read review figures and report net constraint quantities.
- `src/server/modules/plan/home.js` — List maker returns and compare the finish against the baseline.
- `src/server/modules/plan/index.js` — Register and scope resources, monthly plans, photos and reports.
- `src/server/modules/plan/material.js` — Price resources, distribute monthly quantities, check gates, snapshot and validate plans at approval.
- `src/server/modules/plan/phasing.js` — Use matching resource allocations with an activity-day fallback.
- `src/server/modules/plan/reports.js` — Compute authorised report data and verification digests.
- `src/server/modules/plan/revisions.js` — Use submitted Finance context for baseline and delay review.
- `src/server/modules/plan/routes.js` — Recheck the blocked line before creating a material constraint.
- `src/server/modules/bud/ledger.js` — Allow read-only previews without creating check records.
- `src/server/modules/bud/phasing.js` — Select schedule weights by WBS and resource.
- `src/server/modules/core/files/service.js` — Validate activity codes and filter scoped photos.
- `src/server/modules/core/reports.js` — Verify each export and resolve the matching signature history.
- `src/server/modules/ui/navigation.js` — Translate the new menu entries.
- `src/server/platform/workflow/service.js` — Preserve prior reviewers on a targeted return and capture delay figures.
- `src/client/modules/bud/Approval.jsx` — Show the requested revision reason and explain an existing approval lock.
- `src/client/modules/files/labels.js` — Include Quality in the photo purposes.
- `src/client/modules/plan/approval/chains.md` — Document the provisional four approval chains.
- `src/client/modules/plan/Baselines.jsx` — Show financial impact and the budget revision action.
- `src/client/modules/plan/Delivery.jsx` — Provide monthly plans, resource checks, report filters and downloads.
- `src/client/modules/plan/Generation.jsx` — Open evidence and resource assignments from an activity.
- `src/client/modules/plan/Pages.jsx` — Expose constraint proof and evidence during a return.
- `src/client/modules/plan/Photos.jsx` — Capture and browse site evidence with filters and GPS links.
- `src/client/modules/plan/Registers.jsx` — Show delay impact during Finance review.
- `src/client/modules/plan/Weekly.jsx` — Allow proof for completed tasks.
- `src/client/modules/plan/delivery.css` — Size responsive cards, photo grid and sticky actions.
- `src/client/modules/plan/home/ModuleHome.jsx` — Link the three new pages and show the comparison date.
- `src/client/modules/plan/index.js` — Lazy-load delivery pages with permission metadata.
- `src/client/platform/device/camera.js` — Add the activity and user to the camera stamp.
- `src/client/platform/print/printStandard.js` — Declare plan, weekly and delay roles.
- `src/client/platform/shell/AppShell.jsx` — Route authorised users from Scan and Photo.
- `src/client/platform/workdesk/ApprovalProtocol.jsx` — Show skipped Finance, SLA, return targets and evidence.
- `src/client/platform/workdesk/ScanPhotoSheet.jsx` — Add Progress photo to capture options.
- `src/shared/i18n/locales/te/plan.js` — Add Telugu labels for the new screens.
- `src/shared/planPhoto.js` — Format the local capture time, caption and optional coordinates.
- `tests/foundation-files.test.js` — Verify approved proof, scoped activity and constraint photos.
- `tests/foundation-start.test.js` — Account for migration 101 and added resource audits.
- `tests/plan-earlier-return.test.js` — Verify a return to PM keeps the original check.
- `tests/plan-gate.test.js` — Check monthly quantities, denial, approval and Stores allocation.
- `tests/plan-photo-stamp.test.js` — Check stamp text, GPS fallback and project isolation.
- `tests/plan-protocol.test.js` — Verify the chain and signed names.
- `tests/plan-reports.test.js` — Check the catalogue, rows, permissions and stale downloads.

## Screenshots

| Page | 360 px | 1280 px |
| --- | --- | --- |
| Finance review | [Phone](fresh-ui/13-plan/protocol-360.png) | [Desktop](fresh-ui/13-plan/protocol-1280.png) |
| Lakeview materials | [Phone](fresh-ui/13-plan/material-360.png) | [Desktop](fresh-ui/13-plan/material-1280.png) |
| NH-44 materials | [Phone](fresh-ui/13-plan/material-bridge-360.png) | [Desktop](fresh-ui/13-plan/material-bridge-1280.png) |
| Site photos | [Phone](fresh-ui/13-plan/photos-360.png) | [Desktop](fresh-ui/13-plan/photos-1280.png) |
| Milestone report | [Phone](fresh-ui/13-plan/reports-360.png) | [Desktop](fresh-ui/13-plan/reports-1280.png) |

Visual approval: pending with the owner
