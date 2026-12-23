# Planning pages 1–12 · Prompts 144 and 145

## Server and storage

- `20261224100000_planning_pages.up.sql` registers eleven new navigation entries, promotes the existing look-ahead route and installs the three feature switches.
- `20261224100000_planning_pages.down.sql` removes migration-owned entries, restores the previous look-ahead route and preserves operational history.
- `ui_navigation_entries` associates each page with its permission and feature flag.
- `core_feature_flags` adds ff.plan.p1302, ff.plan.p1303 and ff.plan.p1304. The original ff.plan.p1301 remains the module gate.
- `plan_documents` stores numbered versions, status, baseline metadata and the most recent reversible edit in the existing payload.
- `plan_activities` supplies WBS, dates, resource quantities and milestone references for each schedule.
- `plan_links` stores validated finish-to-start dependencies.
- `plan_constraints` stores the activity, need-by date, owner and outcome.
- `plan_progress` retains the existing cumulative progress records.
- `proj_wbs` supplies project-specific template rows and validates imports.
- `wf_instances` supplies the existing schedule and baseline approval protocol.
- `core_idempotency_keys` and `core_audit` retain replay receipts and write history through the platform services.

The migration reuses the existing business tables. The service checks the project and schedule-view scope alongside page rights. Schedule generation, import and new versions issue a number through the existing series. The Project Controls Manager can issue a schedule as well as edit it, alongside the Planning Engineer. Schedule and baseline approval still use the workflow engine. Only the maker can edit an open version or submit it. Approval supersedes the earlier schedule.

### Server routes and tests

Paths in the table are relative to `/api/v1/plan`. The route tests exercise each read as a permitted planner, a denied account and a planner assigned to a different project. Every new write is checked against a site user without the editing right.

| Route | Tested behavior |
|---|---|
| GET schedules | Version, data date, active baseline, completion, counts and protocol |
| GET activities | WBS, state, dates, predecessors, duration and float |
| GET generate | Project WBS choices |
| GET critical | Unfinished driving activities in date order |
| GET gantt | Timeline, draft ownership, revision version and undo availability |
| GET histogram | Quantities by start month and unit |
| GET programme | Schedule selection, status, version and printable rows |
| GET import | Target project and WBS scope |
| GET baselines | Number, reason, kind, completion and current approval step |
| GET variance | Counts and filtered activity differences, invalid filter rejection |
| GET lookahead/board | Readiness and Monday week start |
| GET constraints | Activity, owner, status, need-by date and action rights |
| POST schedules/version | One draft from the current approved schedule and safe replay |
| POST schedules/calculate | Recalculate the schedule graph and quality indicators |
| POST schedules/submit | Reject overlapping dependencies and send through the protocol |
| POST gantt/edit | Dates, duration, links, stale version and cycle checks |
| POST gantt/undo | Restore the previous change |
| POST generate/preview | Validate the template and return proposed activities |
| POST generate | Create a numbered draft |
| POST import/preview | Validate mapped rows, dates, codes and dependencies |
| POST import | Save the checked schedule and links as a draft |
| POST constraints | Add an owned constraint to an approved activity |
| POST constraints/clear | Resolve an open constraint while preserving budget stops |
| POST constraints/waive | Waive an open constraint |
| POST progress | Existing cumulative progress checks and replay |
| POST /api/v1/workflow/tasks/:id/act | Existing project controls and manager approvals, supersession |
| POST /api/v1/core/report-signoffs | Programme print rights, current version, row count and approved history |

The Planning tests cover draft and approved behavior, real project data, cross-project denial, 403, 409, 422, disabled flags and replay. The Lakeview demo has 286 activities, 38 critical and nine open or stopped constraints. NH-44 has 214 activities, 31 critical and six constraints. Its first outstanding critical activities run from pile cap P7 through pier shaft, pier cap and bearings to girder erection on span P6–P7. Lakeview Rev 1 is in force. NH-44 retains Rev 0 while its 45-day extension waits with Finance in cycle two.

## Implementation and review

The starting checkout had a Planning dashboard and basic drill-down registers. Eleven target paths had no dedicated page. Look-ahead was a flat list. At 360 px the first pass exposed a clipped page navigation strip, crowded activity dates and a CSV mapping conflict between the schedule name and the title column. The final layout uses a phone selector, separate date lines and distinct mapping fields. The supplied files did not include the named design PNGs, so visual comparison used the written requirements and the existing workdesk.

| Page | Pattern | 360 px | 1280 px |
|---|---|---|---|
| Schedules | WorkList and DetailPanel | [360](fresh-ui/13-plan/schedules-page-360.png) | [1280](fresh-ui/13-plan/schedules-page-1280.png) |
| Activities | WBS groups | [360](fresh-ui/13-plan/activities-page-360.png) | [1280](fresh-ui/13-plan/activities-page-1280.png) |
| Generate Activities from Template | Form and preview | [360](fresh-ui/13-plan/generate-page-360.png) | [1280](fresh-ui/13-plan/generate-page-1280.png) |
| Critical Path & Float Report | Scrollable table | [360](fresh-ui/13-plan/critical-page-360.png) | [1280](fresh-ui/13-plan/critical-page-1280.png) |
| Gantt Planner | WBS bars and Move sheet | [360](fresh-ui/13-plan/gantt-page-360.png) | [1280](fresh-ui/13-plan/gantt-page-1280.png) |
| Resource Histogram | Chart and table | [360](fresh-ui/13-plan/histogram-page-360.png) | [1280](fresh-ui/13-plan/histogram-page-1280.png) |
| Printable Programme | Preview and signed downloads | [360](fresh-ui/13-plan/programme-page-360.png) | [1280](fresh-ui/13-plan/programme-page-1280.png) |
| Import Schedule | File, map, check and import | [360](fresh-ui/13-plan/import-page-360.png) | [1280](fresh-ui/13-plan/import-page-1280.png) |
| Baselines | Grouped revision list | [360](fresh-ui/13-plan/baselines-page-360.png) | [1280](fresh-ui/13-plan/baselines-page-1280.png) |
| Variance and Quality | Filter chips and fixed-column table | [360](fresh-ui/13-plan/variance-page-360.png) | [1280](fresh-ui/13-plan/variance-page-1280.png) |
| Look-ahead Board | Weekly board | [360](fresh-ui/13-plan/lookahead-page-360.png) | [1280](fresh-ui/13-plan/lookahead-page-1280.png) |
| Constraint Log | Action list | [360](fresh-ui/13-plan/constraints-page-360.png) | [1280](fresh-ui/13-plan/constraints-page-1280.png) |

The activity template uses the selected project WBS in code order and an entered duration. Import accepts UTF-8 CSV with up to 500 rows. The calculation uses inclusive calendar days and finish-to-start links. The histogram groups measured requirements by unit and start month, with a separate activity-start count for work without quantities. The programme uses the shared print kit and signs the filtered selection against the project and schedule version.

### Files

- `src/shared/planning.js` defines the twelve paths, labels, rights and flags.
- `src/server/modules/plan/index.js` mounts the page and action handlers and applies replay protection.
- `src/server/modules/plan/routes.js` validates queries and writes and builds the scoped page data.
- `src/server/modules/plan/network.js` calculates the critical path, float and open ends.
- `src/server/modules/plan/service.js` shares the calculation and supersedes earlier approved schedules.
- `src/server/modules/plan/home.js` tracks unresolved constraints across versions by activity code.
- `src/server/modules/core/flags.js` registers the feature defaults.
- `src/server/modules/core/reports.js` authorizes and validates signed programme downloads.
- `src/server/modules/ui/navigation.js` checks the module gate and translates menu labels.
- `seeds/demo/plan.js` links the P7 work sequence and preserves project totals.
- `src/client/modules/plan/index.js` registers lazy routes.
- `src/client/modules/plan/api.js` centralizes page requests and mutations.
- `src/client/modules/plan/Pages.jsx` renders the lists, schedule details, Gantt, chart, board, variance and controls.
- `src/client/modules/plan/ProgrammeForm.jsx` maps CSV fields and previews template and file inputs.
- `src/client/modules/plan/pages.css` contains responsive layout, fixed table columns and touch sizing.
- `src/client/modules/plan/home/ModuleHome.jsx` shares the progress form and respects page access.
- `src/client/modules/updates/Dashboard.jsx` passes document metadata to the shared print kit.
- `src/shared/i18n/locales/te/plan.js` adds Telugu page names, filters and actions.
- `docs/erp/DB_CHANGES.md` records the migration.
- `docs/erp/FLAGS.md` documents page switches.
- `docs/erp/PERMISSION_BASELINE.json` registers the viewing, import, print and constraint rights.
- `tests/foundation-start.test.js` checks migration count and enabled flags.
- `tests/plan-routes.test.js` covers the page and action API contracts.
- `e2e/plan-pages.spec.js` checks each page, enlarged text, permissions and screenshots.
- `e2e/plan-edits.spec.js` exercises both download formats, version creation, duration change, undo and submission.

## Check results

- Fresh migration applied 99 migrations. All 62 tests in erp:migration-check passed.
- Demo seeding wrote 72,090 rows including audit entries, then zero on replay.
- Database lint checked 260 tables. The permission audit checked 855 method and path pairs, 34 roles and 189 permissions.
- Lint, type checking and production build passed. The bundler emitted module directive warnings.
- The two phases of npm test ran separately. All 331 Node tests passed. The complete browser run passed 450 cases in 44.3 minutes, including the route checks.
- The focused Planning suite passed 12 cases across mobile, tablet and desktop, including the additional three draft edit and PDF/Excel download cases registered after the full browser run began.
- The page checks used 360, 390, 768 and 1280 px, normal and XL text, noOverflow and bigEnough. The 24 linked PNGs were checked for their requested widths.

Visual approval: pending with the owner
