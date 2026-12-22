# Projects · pages 13–24 · prompts 114 and 115

## Database and server

| Object | Change |
|---|---|
| `migrations/20261222073200_proj_coordination.up.sql` | Migration 87 adds the BOQ location table and indexes, 11 navigation entries and two feature defaults. Risk Dashboard already had an entry. |
| `migrations/20261222073200_proj_coordination.down.sql` | Removes the new navigation entries and migration defaults. Retains audited business data for a later upgrade. |
| `proj_boq_locations` | New table with id, company_id, project_id, line_id, site_id, created_at, created_by, updated_at, updated_by, deleted_at and version. One location per company, project and line. |
| `proj_boq_lines` | Reuses WBS, integer quantity in thousandths and rate in paise. Mapping preserves the saved price and quantity. |
| `proj_records` | Reuses versioned records and the existing setup field for meeting details, contacts, assessment and outcomes. No column changes. |
| `ui_navigation_entries` | Registers list, form and document destinations with permission and flag checks. Document links open from their registers. |
| `core_feature_flags` | Adds BOQ tools and coordination defaults for development, test and demo. |
| `ui_work_items` | Final approval assigns the action to its owner. Recording the outcome closes the task. |

The existing `ff.proj.p1004` switch applies to all pages. `ff.proj.boq` also gates import, mapping and reports. `ff.proj.coordination` gates team, stakeholders, meetings and actions. BOQ uses `proj.version.view` and `proj.version.create`. Other pages use `proj.project.view` with the existing `proj.milestone.create` for risks and the new `proj.coordination.create` for PCMGR and PLAN. Team entries describe responsibilities. They do not change access rights.

### Routes and page patterns

All Project paths below use the `/api/v1/proj` prefix. GET accepts project scope and an optional record ID. The server checks the company, project, permission and feature switches. POST uses idempotency and audited service writes. The standard workflow checks who can submit, return, resubmit and approve. The maker cannot approve their own submission.

| Page | Method and path | Pattern | Behaviour |
|---|---|---|---|
| 13 | GET, POST `/version` | Record | View lines and drawings, save, edit and submit a BOQ version. Existing Versions links remain supported. |
| 14 | GET, POST `/boq-import` | Form | Read the first Excel worksheet or paste tab or comma separated rows, validate each row on the server, then save a draft. |
| 15 | GET, POST `/boq-mapping` | Form | Map each line once. Only the maker can update a current draft or returned version. |
| 16 | GET `/boq-reports` | Board | Select a version and switch between WBS details and site totals. Draft and approved amounts remain separate. |
| 17 | GET, POST `/team` | List | Assign a project member and responsibility, check duplicates, edit and route for approval. |
| 18 | GET, POST `/stakeholders` | List | Record organisation, contact, role and owner with review. |
| 19 | GET `/meetings` | List | Filter by project, text and state. Open the meeting record for changes. |
| 20 | GET, POST `/meeting` | Record | Record chair, date, venue, attendees and minutes. Assign follow-ups from approved minutes. |
| 21 | GET, POST `/action-tracker` | List | Track linked actions, due dates and owners. Only the assigned owner can record an outcome after approval. |
| 22 | GET, POST `/risk-dashboard` | Board | Show counts for risks, opportunities, high risks and closed items. Retain the original write endpoint. |
| 23 | GET `/risks` | List | Search and filter the register. Open the risk record for changes. |
| 24 | GET, POST `/risk` | Record | Record a risk or opportunity, owner, likelihood, impact, response and closing outcome. |
| Shared | POST `/api/v1/core/report-signoffs` | Export | Checks BOQ permission and flags and uses the Projects sign-off chain for PDF and Excel. |

The existing `STANDARD_PROJECT_NO_MONEY` protocol routes reviews to the project manager and project director. Final decisions use the existing workflow hook. These pages create no financial posting or new event type. Drawings come from the selected WBS item.

### Server checks

All 8 Projects tests passed. Coverage includes allowed reads, denied access (403), project boundaries, validation (422), switches (404), stale versions (409), repeated submissions, draft mapping, sign-off access for both formats, independent approval, return, resubmission, action assignment and owner-only completion. The checks also cover dashboard totals and monthly close.

A clean demo wrote 62,110 rows including audit and zero on the second run. Upgrading a copy of the earlier Projects demo wrote 398 rows and zero on replay. Each project has two team members, one stakeholder, approved minutes, an approved linked action and an additional risk or opportunity. The fixture checks 34 project records, 71 audit entries for them and 10 BOQ location mappings.

## Screen review

At 360 px on the starting revision, BOQ, Import BOQ, Mapping, BOQ Reports, Project Team, Stakeholders, Meetings, Meeting, Action Item Tracker, the Risk and Opportunity Register and Risk all showed “Record or page unavailable”. There was no working content on those 11 routes to measure for clipping or touch size. Risk Dashboard showed the NH44-B land risk R-04 alone, with no Lakeview example, score breakdown or opportunity filter. The archive includes a separate original capture for each route.

The new screens keep the five phone navigation slots and camera shortcut. Registers show an inline preview on wide screens and open the selected record on phones. They use text statuses, Indian number grouping, translated controls, loading placeholders, empty states and retry controls.

### Implementation choices and limitations

- The briefs mentioned a design ZIP. Only the Markdown briefs were supplied. Visual review uses the repository's compact shell and shared workdesk controls.
- BOQ import accepts up to 200 lines with one line per WBS item. Each row has WBS code or name, unit, quantity, rupee rate and optional location. Quantities allow three fractional digits and rates allow two. A location is required when saving a mapping.
- Likelihood and impact use 1–5 scales. An open risk with a product of 15 or higher is high risk. Historical records without an assessment remain unscored. The two additional examples score 12 and 20.
- Browser checks used Chromium at 360 × 740, 390 × 844, 768 × 1024 and 1280 × 800 with normal and XL text. The screenshots use normal text. The 390 px pass shares the test database with the 360 px pass, so it also shows the earlier test entries.

## Files changed

| File | Purpose |
|---|---|
| `docs/erp/DB_CHANGES.md` | Describes the new line and location relation, navigation and rollback. |
| `docs/erp/FLAGS.md` | Lists feature defaults for BOQ tools and project coordination. |
| `docs/erp/NAMES_MAP.md` | Documents the BOQ import columns, mapping rules, owner actions and scoring. |
| `docs/erp/PERMISSION_BASELINE.json` | Grants the project coordination create permission to PCMGR and PLAN. |
| `e2e/app-frame.spec.js` | Checks the visible Projects navigation count for a site engineer. |
| `e2e/proj-home.spec.js` | Checks that the existing R-04 link remains available alongside other risks. |
| `e2e/proj-pages.spec.js` | Tests routes 13–24, record links, action assignment, risk scoring, BOQ imports, mapping and downloads. |
| `e2e/proj-review.js` | Positions the current form fields and report totals in the review screenshots. |
| `migrations/20261222073200_proj_coordination.down.sql` | Removes new navigation and feature defaults while retaining project data. |
| `migrations/20261222073200_proj_coordination.up.sql` | Adds the location table, indexes, new navigation rows and switch defaults. |
| `seeds/demo/coordination.js` | Seeds both projects through service and approval calls inside the demo transaction. |
| `seeds/demo/two-projects.js` | Runs the new demo step after the original project records. |
| `src/client/modules/proj/Boq.jsx` | Provides spreadsheet import and preview, site mapping, summaries, PDF and Excel. |
| `src/client/modules/proj/Coordination.jsx` | Renders searchable registers, status filters, risk totals and a desktop detail pane. |
| `src/client/modules/proj/Editor.jsx` | Adds typed fields for members, contacts, meetings, follow-ups and risks and preserves locations on BOQ edits. |
| `src/client/modules/proj/Workspace.jsx` | Connects the registers, detail screens, meeting actions, BOQ tools and owner completion. |
| `src/client/modules/proj/index.js` | Uses the shared page flag for each registered destination. |
| `src/client/modules/proj/labels.js` | Provides Telugu names, controls, statuses and validation messages. |
| `src/client/modules/proj/projects.css` | Adds responsive work lists, report and import forms, risk counts and desktop previews. |
| `src/server/modules/core/flags.js` | Seeds the two new feature switches. |
| `src/server/modules/core/reports.js` | Registers the BOQ export and checks project permissions and switches. |
| `src/server/modules/proj/boq.js` | Converts decimal text, checks all lines and remaps drafts without accepting replacements for quantities or rates. |
| `src/server/modules/proj/coordination.js` | Validates project assignments, minutes and risk scoring and restricts completion to the owner. |
| `src/server/modules/proj/index.js` | Registers the new mapping table. |
| `src/server/modules/proj/provision.js` | Resolves permissions and workflows, records change details and assigns approved actions. |
| `src/server/modules/proj/reads.js` | Resolves WBS drawings, locations, reports, meetings, linked actions and risk counts within scope. |
| `src/server/modules/proj/routes.js` | Mounts new page APIs and dispatches import, mapping and completion requests. |
| `src/server/modules/proj/service.js` | Validates new document fields and saves line locations alongside versioned BOQs. |
| `src/server/modules/ui/home.js` | Suppresses action assignments when project coordination is switched off. |
| `src/server/modules/ui/navigation.js` | Requires the parent Projects switch as well as the individual page switch. |
| `src/shared/projectPages.js` | Registers page titles, paths, flags, permissions and detail targets. |
| `tests/demo-two-projects.test.js` | Verifies record, audit and site mapping counts. |
| `tests/foundation-start.test.js` | Verifies migration 87, feature defaults, audit counts and health. |
| `tests/proj-routes.test.js` | Exercises role and project boundaries, BOQ precision, replay, stale writes, workflow transitions, flags and owner completion. |

## Check results

| Command | Result |
|---|---|
| `npm run migrate` and `npm run seed:demo` twice | Applied 87 migrations on a clean database. Seed replay added zero rows on both clean and upgraded demos. |
| `npm run erp:db-check` | Integrity, foreign keys, schema, 87 checksums and one company audit chain verified. |
| `npm run erp:migration-check` | 59 passed. |
| `npm run erp:db-lint` | 215 tables checked. |
| `npm run erp:permission-audit` | 692 method and path pairs, 34 roles and 145 permissions. |
| `npm run lint` and `npm run typecheck` | Both passed. |
| `npm run build` and `npm run erp:bundle-budget` | Both passed. |
| `node --test tests/proj-*.test.js` | 8 passed, including owner-only risk closure and the historical unrated risk. |
| Focused Playwright review of pages 13–24 | 3 device projects passed. All 12 pages checked at four widths. |

- `npm test` passed all 283 Node tests. The initial Playwright run passed 355 of 357 tests and exited with two mobile timeouts. The app menu and approval list both passed when rerun on the mobile test server with a single worker and unchanged time limits. All Projects, compact layout and shell visual checks passed on their first run in the full suite.
- `npm run erp:route-check` passed all 243 checks in one run.
- `npx playwright test e2e/proj-pages.spec.js e2e/proj-home.spec.js --timeout=120000` passed all 9 tests for the dashboard and pages 1–24 in a fresh run.


Early browser runs identified an empty initial BOQ selection and a missing Projects chain for report downloads. Both were fixed. The high-risk drill-down test now compares with the server metric and checks R-05 and the opportunity exclusion, accounting for the draft saved at the first phone width. The final focused runs check overflow, 44 px targets, clipping at XL, page errors and console errors. The archive includes before images, test logs, source patch and the sample draft BOQ downloads. Both exports show ₹1,48,05,00,000 and the three sign-off roles.

## Screenshots

![Location totals at 360 px](fresh-ui/114/location-report-360.png)

![Location totals at 1280 px](fresh-ui/114/location-report-1280.png)

![Risk Dashboard at 360 px](fresh-ui/115/risk-dashboard-360.png)

![Risk Dashboard at 1280 px](fresh-ui/115/risk-dashboard-1280.png)

| View | 360 | 390 | 768 | 1280 |
|---|---|---|---|---|
| BOQ | [360 px](fresh-ui/114/version-360.png) | [390 px](fresh-ui/114/version-390.png) | [768 px](fresh-ui/114/version-768.png) | [1280 px](fresh-ui/114/version-1280.png) |
| Import BOQ | [360 px](fresh-ui/114/boq-import-360.png) | [390 px](fresh-ui/114/boq-import-390.png) | [768 px](fresh-ui/114/boq-import-768.png) | [1280 px](fresh-ui/114/boq-import-1280.png) |
| Import preview | [360 px](fresh-ui/114/import-preview-360.png) | [390 px](fresh-ui/114/import-preview-390.png) | [768 px](fresh-ui/114/import-preview-768.png) | [1280 px](fresh-ui/114/import-preview-1280.png) |
| WBS and Location Mapping | [360 px](fresh-ui/114/boq-mapping-360.png) | [390 px](fresh-ui/114/boq-mapping-390.png) | [768 px](fresh-ui/114/boq-mapping-768.png) | [1280 px](fresh-ui/114/boq-mapping-1280.png) |
| BOQ Reports | [360 px](fresh-ui/114/boq-reports-360.png) | [390 px](fresh-ui/114/boq-reports-390.png) | [768 px](fresh-ui/114/boq-reports-768.png) | [1280 px](fresh-ui/114/boq-reports-1280.png) |
| Location totals | [360 px](fresh-ui/114/location-report-360.png) | [390 px](fresh-ui/114/location-report-390.png) | [768 px](fresh-ui/114/location-report-768.png) | [1280 px](fresh-ui/114/location-report-1280.png) |
| Project Team | [360 px](fresh-ui/114/team-360.png) | [390 px](fresh-ui/114/team-390.png) | [768 px](fresh-ui/114/team-768.png) | [1280 px](fresh-ui/114/team-1280.png) |
| Stakeholders | [360 px](fresh-ui/114/stakeholders-360.png) | [390 px](fresh-ui/114/stakeholders-390.png) | [768 px](fresh-ui/114/stakeholders-768.png) | [1280 px](fresh-ui/114/stakeholders-1280.png) |
| Meetings | [360 px](fresh-ui/115/meetings-360.png) | [390 px](fresh-ui/115/meetings-390.png) | [768 px](fresh-ui/115/meetings-768.png) | [1280 px](fresh-ui/115/meetings-1280.png) |
| Meeting | [360 px](fresh-ui/115/meeting-360.png) | [390 px](fresh-ui/115/meeting-390.png) | [768 px](fresh-ui/115/meeting-768.png) | [1280 px](fresh-ui/115/meeting-1280.png) |
| Assign an action | [360 px](fresh-ui/115/assign-action-360.png) | [390 px](fresh-ui/115/assign-action-390.png) | [768 px](fresh-ui/115/assign-action-768.png) | [1280 px](fresh-ui/115/assign-action-1280.png) |
| Action Item Tracker | [360 px](fresh-ui/115/action-tracker-360.png) | [390 px](fresh-ui/115/action-tracker-390.png) | [768 px](fresh-ui/115/action-tracker-768.png) | [1280 px](fresh-ui/115/action-tracker-1280.png) |
| Risk Dashboard | [360 px](fresh-ui/115/risk-dashboard-360.png) | [390 px](fresh-ui/115/risk-dashboard-390.png) | [768 px](fresh-ui/115/risk-dashboard-768.png) | [1280 px](fresh-ui/115/risk-dashboard-1280.png) |
| Risk and Opportunity Register | [360 px](fresh-ui/115/risks-360.png) | [390 px](fresh-ui/115/risks-390.png) | [768 px](fresh-ui/115/risks-768.png) | [1280 px](fresh-ui/115/risks-1280.png) |
| Risk | [360 px](fresh-ui/115/risk-360.png) | [390 px](fresh-ui/115/risk-390.png) | [768 px](fresh-ui/115/risk-768.png) | [1280 px](fresh-ui/115/risk-1280.png) |
| New risk assessment | [360 px](fresh-ui/115/risk-form-360.png) | [390 px](fresh-ui/115/risk-form-390.png) | [768 px](fresh-ui/115/risk-form-768.png) | [1280 px](fresh-ui/115/risk-form-1280.png) |

Visual approval: pending with the owner
