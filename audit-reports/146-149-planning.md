# Planning 146–149 · CLS Infra ERP

## Database and server

| Migration or table | Change |
| --- | --- |
| `20261224120000_planning_field.up.sql` | Adds the Planning fields, backfills WBS and milestone links, registers navigation and enables delay management for development and test. |
| `20261224120000_planning_field.down.sql` | Reverts the navigation and migration-owned flag entries. Keeps operational columns, indexes, tables and data available for reapplication. |
| `plan_code_masks` | Stores the company and project mask, separator, location quantities and template settings. |
| `plan_lookaheads` | Stores the approved schedule, week and a dated snapshot of the activity cards. |
| `plan_activities` | Stores WBS node, location, crew, activity type, progress in basis points, linked BOQ IDs and project milestone. |
| `plan_commitments` | Adds planned and recorded dates and progress in basis points. |
| `plan_constraints` | Retains the gate request and response with the existing check link. |
| `proj_milestones` | Adds forecast date and calculation timestamp to the linked project milestone. |
| `ctr_milestones` | Adds the same forecast fields to the linked contract milestone. |
| `core_feature_flags` | Registers ff.plan.p1305 for delays, time impact and summary. Demo company override comes from the flag seed. |
| `ui_navigation_entries` | Enables weekly work and milestones and adds the delay, impact, summary and calendar entries. |
| `plan_documents` | Reuses the weekly and delay records, approval tasks, revisions and document numbers. |
| `plan_calendars` | Uses existing calendar names, rest days and holiday dates. |

The server stores money in paise and quantities in thousandths. Schedule visibility, project access, feature flags and action permissions are checked before writes. Creation and recording use the existing HTTP idempotency mechanism. Records use the audit store. The existing weekly and delay approval workflows remain authoritative.

### HTTP routes

Paths below are relative to `/api/v1`. The list includes shared Planning endpoints in the affected router, including existing actions retained for compatibility.

| Method and path | Permission | Behaviour |
| --- | --- | --- |
| `GET /plan/home` | `plan.schedule.view` | Planning dashboard, readiness and schedule metrics |
| `GET /plan/dependencies` | `plan.schedule.view` | Scoped activity links |
| `GET /plan/progress` | `plan.schedule.view` | Scoped cumulative progress |
| `GET /plan/schedules` | `plan.schedule.view` | Schedules and completion summary |
| `GET /plan/activities` | `plan.schedule.view` | Activities and WBS sections for the selected schedule |
| `GET /plan/generate` | `plan.schedule.edit` | Project tree, templates, locations and mask |
| `GET /plan/critical` | `plan.schedule.view` | Critical activities and float |
| `GET /plan/milestones` | `plan.schedule.view` | Linked milestones, status and authorised commercial amounts |
| `GET /plan/gantt` | `plan.schedule.view` | Activity network, summary, contract ticks and forecast diamonds |
| `GET /plan/histogram` | `plan.resource.view` | Resource demand by period |
| `GET /plan/programme` | `plan.schedule.print` | Printable programme and approvals |
| `GET /plan/import` | `plan.schedule.import` | Import context |
| `GET /plan/baselines` | `plan.baseline.view` | Baseline revisions |
| `GET /plan/variance` | `plan.baseline.view` | Schedule variance against approved dates |
| `GET /plan/lookahead/board` | `plan.lookahead.view` | Six weeks of readiness, crew, constraints and snapshots |
| `GET /plan/constraints` | `plan.constraint.view` | Constraint owners, need-by dates and budget results |
| `GET /plan/weekly` | `plan.weekly_plan.view` | Weekly history, task outcomes and PPC |
| `GET /plan/delays` | `plan.delay.view` | Delay register, evidence count and approval protocol |
| `GET /plan/tia` | `plan.delay.analyse` | Delay and affected activity choices |
| `GET /plan/delay-summary` | `plan.delay.view` | Days, impact totals, cause, responsibility and capped LD |
| `GET /plan/calendars` | `plan.calendar.view` | Work calendar cards and holidays |
| `POST /plan/schedules/version` | `plan.schedule.edit` | Clone a schedule with WBS and milestone links |
| `POST /plan/schedules/calculate` | `plan.schedule.edit` | Calculate network dates and publish approved forecasts |
| `POST /plan/schedules/submit` | `plan.schedule.edit` | Send a draft through schedule approval |
| `POST /plan/gantt/edit` | `plan.schedule.edit` | Update draft dates and links |
| `POST /plan/gantt/undo` | `plan.schedule.edit` | Revert the draft edit |
| `POST /plan/generate/preview` | `plan.schedule.edit` | Validate masks and codes, show existing activities, warnings and quantities |
| `POST /plan/generate` | `plan.schedule.edit` | Create missing activities and links in a draft |
| `POST /plan/import/preview` | `plan.schedule.import` | Check import rows |
| `POST /plan/import` | `plan.schedule.import` | Create the import draft |
| `POST /plan/constraints` | `plan.constraint.edit` | Log a constraint and run applicable material gate |
| `POST /plan/constraints/clear` | `plan.constraint.edit` | Clear an eligible issue |
| `POST /plan/constraints/waive` | `plan.constraint.edit` | Record a permitted waiver |
| `GET /plan/schedules/:id/activities` | `plan.schedule.view` | Read duration-weighted sections with groupBy=wbs |
| `GET /plan/schedules/:id/milestones` | `plan.schedule.view` | Return project and schedule milestones for one schedule |
| `PUT /plan/activities/:id/boq` | `plan.schedule.edit` | Validate BOQ lines and update quantity on the maker's draft |
| `PUT /plan/activities/:id/milestone` | `plan.schedule.edit` | Change the linked milestone on the maker's draft |
| `GET /plan/weekly-plans` | `plan.weekly_plan.view` | List weekly work plans using the same project checks |
| `GET /plan/ppc` | `plan.weekly_plan.view` | Closed weeks, crews and miss reasons with a bounded weeks parameter |
| `POST /plan/weekly/create` | `plan.weekly_plan.edit` | Build the week from Ready activities in week one |
| `POST /plan/weekly/submit` | `plan.weekly_plan.edit` | Submit the maker's weekly work plan |
| `POST /plan/weekly/close` | `plan.weekly_plan.edit` | Close a recorded week after checking every outcome |
| `POST /plan/lookahead/save` | `plan.weekly_plan.edit` | Save the current board |
| `POST /plan/weekly/record` | `plan.weekly_plan.record` | Apply versioned task outcomes from the offline queue |
| `POST /plan/calendars` | `plan.calendar.edit` | Create or edit working days and holidays |
| `POST /plan/delays` | `plan.delay.edit` | Create or update a draft delay |
| `POST /plan/delays/submit` | `plan.delay.edit` | Submit a delay to the approval workflow |
| `POST /plan/tia/preview` | `plan.delay.analyse` | Propagate a sequential fragnet through successors without changing the schedule |
| `POST /plan/progress` | `plan.schedule.edit` | Record later cumulative progress on the active schedule |
| `GET /proj/projects/:id/milestones` | Project view | Exposes forecast date and time on existing milestone records. |
| `PATCH /proj/milestones/:id` | Project milestone management | Existing field achievement action with date and record version. |
| `GET /bud/budgets/:id` | Budget view | Reads the active budget for activity detail. |
| `POST /core/report-signoffs` | Report-specific | Validates current counts and approval details on programme, weekly and PPC exports. |

The shared record file service attaches PROGRESS images to a commitment and MILESTONE images to the project record. The shared workflow task endpoint resolves approvals. A listener for `core.revision.approved` rechecks stopped Material requests on the new budget and clears them only on a Within budget result.

### Server checks

* `npm run migrate` applied 100 migrations to a clean demo database and one to the prior 99-migration database. Both started successfully. Fresh demo seeding wrote 72,189 rows including audit and zero on replay. Upgrade seeding wrote 2,049 and zero on replay.
* `npm run erp:migration-check` passed 63 of 63, including rollback, reapplication, demo restrictions, file purposes and project isolation.
* `npm run erp:db-lint` passed for 262 tables. The permission audit passed with 873 registered method and path pairs.
* The 12 distinct Planning server tests cover access denials, document replay, an independent approval chain, WBS generation and BOQ quantities, budget visibility, link changes, the forecast on both records, capped damages, readiness, weekly task outcomes, PPC and the budget revision listener.
* The health response from the development server on port 5185 reported both application and database OK with 100 migrations.
* The full unit phase of `npm test` passed 334 tests with two initial failures. The demo count expected 285 issued numbers before the extra Lakeview delay. With the expectation updated to 286 the same test passed on its own. The project reports test exposed a linked contract amount overriding a saved project percentage. Projects and Planning now use the explicit project payment when supplied, preserving the signed contract record. All 7 tests in the combined project reports and project and Planning milestone rerun passed. The unit failures stopped the automatic browser phase. The Planning tests, including the new project validation matrix, and browser suites ran separately.

## Screens and acceptance evidence

The previous shell entries for weekly work and milestones lacked dedicated workspaces. The remaining delay and calendar pages had no full register to review at 360 px. Existing schedule lists and previews needed more room for code, status and quantity. The shared phone bar stays visible with five slots. Wide preview tables keep the activity code fixed inside a horizontal container. The board uses a week picker on phones, and weekly recording uses a sticky Save action.

| Prompt | Results |
| --- | --- |
| 146 | Weekly Work Plan uses a record and task cards. Delay Register uses a list and evidence details. Time Impact Analysis has a form and preview. Delay Summary has totals and grouped tables. Work Calendars uses settings cards with a monthly grid. The NH-44 monsoon delay DL/00009 has 52 days, 45 impact days, Neutral responsibility and 15 evidence items. Claim value remains — pending the Contracts step. |
| 147 | Choose, Preview and Create use the shared step bar. Lakeview previews 20 activities. The slab section has 18,640 m³ and ₹10,87,58,808.00 at Rev 0. Restricted users see —. NH-44 previews eight piers, including P7 and P8 at 192 m³ each. The API rejects a bad prefix and a repeat generation creates zero duplicates. |
| 148 | Code matching and editable stored links connect schedule and project milestones. NH-44 M-13 moves ₹1,07,50,000.00 from 31 Mar to 22 Apr 2027, 22 days late and At risk. M-20 gives 33 days of LD at ₹4,30,000.00 per day, ₹1,41,90,000.00 against a cap of ₹8,60,00,000.00. Users without the commercial rights cannot see amounts. |
| 149 | Lakeview has 55 Ready out of 64, NH-44 has 32 out of 38. The week of 7 Dec shows 41 of 50 or 82% at Lakeview and 17 of 24 or 71% at NH-44. The phone test records Done, Part done at 60% and Not done due to Material. It disconnects at 390 px, saves, reconnects and verifies persisted values after reload. |

### Decisions to review

* The approved schedules already contain Lakeview S11 and S12 and all eight NH-44 pier codes. The preview preserves these existing activities, including the unfinished P7 and P8 needed by the critical path and look-ahead. P1 through P6 are complete.
* The seed represents 2,118 MT reserved against a 2,140 MT allowance in the demo request to show 22.0 MT remaining. This is a Planning illustration. No consumption or financial posting was created. The real budget service determines the stop and subsequent release.
* An explicit payment entered on the project milestone takes precedence in project reports and planning estimates. The linked contract value remains the default. The test changes the project share to 12.5%, checks both views and confirms that the contract amount is unchanged.
* Draft calculations stay within the draft. Recalculation of the approved schedule and final approval publish forecasts. Micro milestones without an explicit parent are grouped with the next contractual milestone by date.
* The role assignments for new actions were chosen from existing project roles. Planning and project controls managers can edit calendars. Weekly editing also includes construction and project managers. Site engineers can record outcomes. Delay editing includes planning, project controls, project and commercial managers.
* The time impact preview treats the entered fragnet as sequential activities at one selected task. It reports the effect on successor dates and completion without changing a baseline.

### Build and browser checks

* Lint, typecheck, production build and bundle budget passed. Vite issued two non-blocking warnings for the lucide-react use client directives.
* The Planning run of `npm run erp:route-check` passed 18 of 18. The full Planning Playwright set passed 21 of 21, including these route scenarios. Compact layout and shell visual tests passed 6 of 6. A separate phone capture run passed 4 of 4.
* Planning browsers used Chromium against the production client and real server, with a fresh copy of the migrated demo database per fixture. The route run was scoped to Planning. The unrelated repository-wide Playwright suites were outside this run.
* Tested widths were 360, 390, 768 and 1280 px with enlarged text, page overflow checks and 44 px touch checks. The captures below are browser viewports at 360, 390 and 1280 px.

| View | Small phone | Phone | Desktop |
| --- | --- | --- | --- |
| Weekly Work Plan | [360 px](fresh-ui/13-plan/weekly-page-360.png) | [390 px](fresh-ui/13-plan/weekly-page-390.png) | [1280 px](fresh-ui/13-plan/weekly-page-1280.png) |
| Record task progress | [360 px](fresh-ui/13-plan/weekly-record-360.png) | [390 px](fresh-ui/13-plan/weekly-record-390.png) | [1280 px](fresh-ui/13-plan/weekly-record-1280.png) |
| Delay Register | [360 px](fresh-ui/13-plan/delays-page-360.png) | [390 px](fresh-ui/13-plan/delays-page-390.png) | [1280 px](fresh-ui/13-plan/delays-page-1280.png) |
| Time Impact Analysis | [360 px](fresh-ui/13-plan/tia-page-360.png) | [390 px](fresh-ui/13-plan/tia-page-390.png) | [1280 px](fresh-ui/13-plan/tia-page-1280.png) |
| Delay Summary | [360 px](fresh-ui/13-plan/delay-summary-page-360.png) | [390 px](fresh-ui/13-plan/delay-summary-page-390.png) | [1280 px](fresh-ui/13-plan/delay-summary-page-1280.png) |
| Work Calendars | [360 px](fresh-ui/13-plan/calendars-page-360.png) | [390 px](fresh-ui/13-plan/calendars-page-390.png) | [1280 px](fresh-ui/13-plan/calendars-page-1280.png) |
| Choose WBS nodes | [360 px](fresh-ui/13-plan/generate-page-360.png) | [390 px](fresh-ui/13-plan/generate-page-390.png) | [1280 px](fresh-ui/13-plan/generate-page-1280.png) |
| Lakeview slab cycle preview | [360 px](fresh-ui/13-plan/generate-LVR-A-360.png) | [390 px](fresh-ui/13-plan/generate-LVR-A-390.png) | [1280 px](fresh-ui/13-plan/generate-LVR-A-1280.png) |
| NH-44 pier shaft preview | [360 px](fresh-ui/13-plan/generate-NH44-B-360.png) | [390 px](fresh-ui/13-plan/generate-NH44-B-390.png) | [1280 px](fresh-ui/13-plan/generate-NH44-B-1280.png) |
| Activities grouped by WBS | [360 px](fresh-ui/13-plan/activities-page-360.png) | [390 px](fresh-ui/13-plan/activities-page-390.png) | [1280 px](fresh-ui/13-plan/activities-page-1280.png) |
| Schedules | [360 px](fresh-ui/13-plan/schedules-page-360.png) | [390 px](fresh-ui/13-plan/schedules-page-390.png) | [1280 px](fresh-ui/13-plan/schedules-page-1280.png) |
| Milestones | [360 px](fresh-ui/13-plan/milestones-page-360.png) | [390 px](fresh-ui/13-plan/milestones-page-390.png) | [1280 px](fresh-ui/13-plan/milestones-page-1280.png) |
| NH-44 payment at risk | [360 px](fresh-ui/13-plan/milestones-risk-360.png) | [390 px](fresh-ui/13-plan/milestones-risk-390.png) | [1280 px](fresh-ui/13-plan/milestones-risk-1280.png) |
| Gantt Planner | [360 px](fresh-ui/13-plan/gantt-page-360.png) | [390 px](fresh-ui/13-plan/gantt-page-390.png) | [1280 px](fresh-ui/13-plan/gantt-page-1280.png) |
| Look-ahead Board | [360 px](fresh-ui/13-plan/lookahead-page-360.png) | [390 px](fresh-ui/13-plan/lookahead-page-390.png) | [1280 px](fresh-ui/13-plan/lookahead-page-1280.png) |
| Constraint Log | [360 px](fresh-ui/13-plan/constraints-page-360.png) | [390 px](fresh-ui/13-plan/constraints-page-390.png) | [1280 px](fresh-ui/13-plan/constraints-page-1280.png) |

## Changed files

| File | Change |
| --- | --- |
| `docs/erp/DB_CHANGES.md` | Records the additive Planning migration and retained data policy. |
| `docs/erp/FLAGS.md` | Describes the existing weekly flag and the new delay gate. |
| `docs/erp/PERMISSION_BASELINE.json` | Assigns Planning view, edit, analysis and field recording rights. |
| `e2e/plan-generate.spec.js` | Checks invalid codes, both previews and creation from the desktop preview. |
| `e2e/plan-milestones.spec.js` | Checks dates, filters, risk, money visibility and permitted phone actions. |
| `e2e/plan-pages.spec.js` | Adds register navigation and responsive checks for Planning workspaces. |
| `e2e/plan-weekly.spec.js` | Records three outcomes and verifies offline replay and persistence. |
| `migrations/20261224120000_planning_field.down.sql` | Reverses navigation and flag changes while preserving operational records. |
| `migrations/20261224120000_planning_field.up.sql` | Adds the Planning schema, link backfill, flags and register navigation. |
| `seeds/demo/plan.js` | Adds repeatable templates, locations, field progress, forecasts and delay evidence. |
| `src/client/modules/plan/Generation.jsx` | Implements stepped generation, WBS activities, detail and BOQ linking. |
| `src/client/modules/plan/Milestones.jsx` | Displays milestone filters, dates, risk, draft linking and field achievement. |
| `src/client/modules/plan/Pages.jsx` | Connects the new workspaces to page state, schedule summary and Gantt. |
| `src/client/modules/plan/ProgrammeForm.jsx` | Keeps the import form separate from activity generation. |
| `src/client/modules/plan/Registers.jsx` | Implements delay detail, impact analysis, totals and monthly calendars. |
| `src/client/modules/plan/Weekly.jsx` | Implements the board, weekly tasks, offline recording, crew PPC and exports. |
| `src/client/modules/plan/api.js` | Supports scoped requests, draft link updates and field recording. |
| `src/client/modules/plan/home/ModuleHome.jsx` | Filters dashboard actions and history against the accessible navigation. |
| `src/client/modules/plan/index.js` | Registers the dedicated Planning screens in the shared shell. |
| `src/client/modules/plan/pages.css` | Styles responsive tables, cards, week columns and sticky actions. |
| `src/client/platform/files/upload.js` | Replays weekly task saves from the existing offline queue. |
| `src/client/platform/workdesk/RecordFiles.jsx` | Keeps task photo uploads on the PROGRESS purpose. |
| `src/server/modules/core/flags.js` | Includes the delay flag in the standard environment configuration. |
| `src/server/modules/core/reports.js` | Checks weekly and PPC row counts and sign-off data. |
| `src/server/modules/plan/field.js` | Handles weekly workflows, readiness, revision events, PPC, calendars, delays and impact previews. |
| `src/server/modules/plan/home.js` | Computes readiness by activity code and restricts document history. |
| `src/server/modules/plan/index.js` | Registers the new tables and routes and resolves project scope for record URLs. |
| `src/server/modules/plan/milestones.js` | Joins milestone records, writes forecasts and calculates payment and LD impact. |
| `src/server/modules/plan/network.js` | Exposes schedule network data needed by the summary. |
| `src/server/modules/plan/routes.js` | Validates requests, checks gates and connects Planning services to the workspaces. |
| `src/server/modules/plan/service.js` | Adds task attachment checks, approval updates and WBS and milestone links. |
| `src/server/modules/plan/wbs.js` | Implements mask validation, draft generation, WBS progress and BOQ links. |
| `src/server/modules/proj/milestones.js` | Returns forecast fields and honours the saved project payment over the contract default. |
| `src/server/platform/db/index.js` | Recognises previously applied additive fields during down and up. |
| `src/shared/i18n/locales/te/plan.js` | Adds Telugu Planning labels. |
| `src/shared/milestoneLink.js` | Matches a saved milestone ID first and falls back to the schedule code. |
| `src/shared/planning.js` | Maps pages to routes, rights and flags. |
| `tests/demo-two-projects.test.js` | Accounts for the additional numbered Lakeview delay. |
| `tests/foundation-files.test.js` | Verifies task photo purpose and cross-project access denial. |
| `tests/foundation-start.test.js` | Adds the delay gate to environment checks. |
| `tests/plan-field-routes.test.js` | Checks all field paths for invalid projects and denied access, plus weekly closure and draft links. |
| `tests/plan-lookahead.test.js` | Checks readiness, PPC, sign-off counts, retries and revision release. |
| `tests/plan-milestones.test.js` | Checks status, LD caps, visibility and forecast write-back. |
| `tests/plan-routes.test.js` | Exercises allowed and denied register reads, writes and submissions. |
| `tests/plan-wbs-code.test.js` | Checks the mask, weighted progress, budgets, BOQ and duplicate generation. |
| `tests/proj-reports.test.js` | Confirms an authorised payment change reaches both reports and leaves the contract amount intact. |

Visual approval: pending with the owner
