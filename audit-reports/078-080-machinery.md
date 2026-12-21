# Machinery · 078–080

## Database and services

Built on the approved Machinery operations in `b925b0e`. The existing Maintenance Dashboard now links to PM Schedule and Job Cards. Eleven new destinations complete pages 19–30. Equipment 360 opens from the register, the existing Machinery record, a document alert or a machine QR.

| Migration or data source | Implementation |
| --- | --- |
| `migrations/20261221070000_plant_fleet.up.sql` | Creates four tables, their indexes, three feature switches and eleven menu entries. Enables the existing Maintenance menu item. |
| `migrations/20261221070000_plant_fleet.down.sql` | Reverses this schema and its menu defaults. Archive records and file links first if already in use. |
| `plant_profiles` | One company and project scoped profile per machine. Stores make, model, serial, year, category, owner, supplier, acquired date, home base, opening meter, diesel limit, operator, employee code, licence and expiry, site and zone. |
| `plant_actions` | Stores kind, number, machine, dates, note, agreement, daily rate, owning, operating and total paise, hours in thousandths and whole units required. Includes audit and version fields. |
| `plant_paper_types` | Seeds eleven types including purchase invoice, warranty and hire agreement. |
| `plant_documents` | Stores machine, type, number, issuer, issued and valid-to dates, unique file, prior version, source reference and current status. |
| `plant_machines` | Supplies the project, code, site tag, name, working status and ownership. The Lakeview EQ-20 demo row is hired for the agreement examples. |
| `plant_entries` | Supplies approved deployment periods, locations, shift meters, available hours and fuel issues. |
| `plant_records` | Supplies earlier shifts, repairs, fuel readings and insurance or fitness deadlines. |
| `plant_checks` | Preserves other imported expiry and consumption checks. |
| `plant_weekly_use` | Supplies the date of the demo snapshot. Live installations use the current day in India. |
| `core_feature_flags` | Enables ff.plant.p1705 for maintenance, p1706 for hire, and p1707 for fleet and planning in development, tests and the demo company. |
| `ui_navigation_entries` | Adds eleven destinations. The existing dashboard, register and machinery record retain their routes. |
| `core_number_issues` | Issues MPS, MJC, MHA, MHB, MOC and MRP numbers. A returned entry retains its number. |
| `wf_instances` | PLANT_ACTION and PLANT_PAPER use the project approval protocol and final decision hook. |
| `core_files` | Stores PDFs and photographs through the common file service, with signed access. |
| `core_record_files` | Associates each paper with one project file. Previous versions remain available. |
| `core_idempotency_keys` | Stores transaction receipts to prevent duplicate creates and submissions. |
| `core_audit` | Records writes. Machine history displays changed field names, person and time without exposing the underlying audit payload. |
| `core_posting_queue` | A final hire bill approval emits plant.hire.approved for Accounts with document, project, date and amount in paise. |

### API

All paths below begin with `/api/v1`. Reads and writes check the authenticated company, project and permissions. List and record responses use the common data envelope. Create, edit, submit and renewal writes use request keys.

| Method and path | Result |
| --- | --- |
| GET /plant/home | The Documents due tile includes current papers and unmatched earlier observations. |
| GET /plant/list | Supplies the existing maintenance filters and document links. |
| GET /plant/record | Retains the earlier Machinery record and its link to the machine. |
| GET /plant/pages/:key | Supplies filters, rows, counts and authorized form choices for all eleven new page keys. |
| GET /plant/pages/:key/record | Resolves a scoped row and the maker's editable fields where applicable. |
| POST /plant/entries/:kind | Validates and numbers a draft for each of the six entry types. |
| PUT /plant/entries/:kind | Checks the maker, version and draft or return state before editing. |
| POST /plant/entries/:kind/submit | Starts or resumes project review. |
| GET /plant/equipment/:id | Returns 25 registration facts in five groups, allowed tabs and current alerts. |
| GET /plant/equipment/:id/documents | Returns available types, current and previous versions, review state and signed download links. |
| POST /plant/equipment/:id/documents | Links a private project upload and starts review for an addition or renewal. |
| GET /plant/documents/due?days=30&projectId=… | Counts expired papers and expiries through the inclusive cutoff. The accepted window is 0–365 days. |
| GET /plant/equipment/:id/tag | Returns the machine QR payload. |
| GET /plant/allocations?equipmentId=… | Returns approved deployment dates, locations and previous assignments. |
| GET /plant/logs?equipmentId=… | Returns up to 30 recent shifts, meter readings, hours and states. |
| GET /plant/issues?equipmentId=… | Returns approved diesel issues in litres. |
| GET /plant/fuel/consumption?equipmentId=… | Shows observations and litres per approved running hour against the limit. |
| GET /plant/maintenance/history?equipmentId=… | Returns previous repairs, approved job cards and scheduled services. |
| GET /plant/fleet/snapshots?equipmentId=… | Returns approved monthly costs and cost per hour. Requires plant.fleet.costs. |
| GET /plant/equipment/:id/history | Returns a project-specific audit timeline. |
| GET /ui/qr/resolve | Resolves the plant_machine record to its Equipment 360 link. |
| POST /core/files/uploads | Opens a resumable project upload. |
| PUT /core/files/uploads/:id | Writes a chunk at the specified offset. |
| POST /core/files/uploads/:id/complete | Completes storage and returns the file reference. |
| GET /workflow/protocol | Supplies decisions and available review actions. |
| POST /workflow/tasks/:id/act | Applies a reviewer decision. |
| POST /core/report-signoffs | Checks filtered report row count and permission for Excel and PDF. |

### Rules and server results

- The existing `plant.register.view` serves the requested equipment-view permission. The register retains `ff.plant.p1702`. Equipment 360 uses `ff.plant.p1701` and the general register switch. The tabs respect allocation, log, maintenance, fuel, file and cost access. The new `plant.fleet.costs` permission covers hire and cost records. A planner gets HTTP 403 on the cost API. A Finance reviewer can review costs without gaining equipment register access.
- Project entry requires the existing `plant.machine.create` permission. Documents also require file attachment rights. The old paper stays current during review. Approval retires it and activates the new paper in one transaction. A fitness or insurance expiry warns the allocator. Existing allocation checks remain in force.
- Hire charges equal approved daily rate times inclusive days within one month. Overlapping active bills are rejected. Review runs through the Project Manager, Finance and Project Director, with the shared higher-value rule where applicable. A returned bill with a different amount must be withdrawn and replaced. Analytical snapshots do not release money.
- All 18 focused Machinery tests passed. They cover service responses for both projects, validation, denied and cross-project reads, disabled switches, drafts, returns, version conflicts, duplicate prevention, signed file access, QR, approvals, billing and sign-offs. The hire test verified one posting after the last reviewer.
- The dashboard still shows 38 machines on site, 33 working, five papers due or expired and four diesel exceptions. Lakeview has two papers due and NH-44 has three. The TP-08 renewal test reduced the NH-44 count from three to two only after final approval.

## Screens and layout

The approved 360 px Maintenance view had repair and document filters with no direct access to service schedules or job cards. Pages 20–30 had no registered components to inspect. The previous equipment record did not expose machine tabs. Each new page was checked at 360 px during implementation. The first phone capture showed the final letter of the approval badge wrapping. Reserving space for the status fixed that.

| Page | Pattern | Change |
| --- | --- | --- |
| 19 · Maintenance Dashboard | List | Adds schedule and job-card shortcuts beside existing filters. |
| 20 · PM Schedule | List and form | Select equipment and schedule service with its work description. |
| 21 · Job Cards | List and form | Review earlier repairs and enter dated maintenance work. |
| 22 · Hire Agreements | List and form | Associate a hire provider, agreement period and daily rate with hired equipment. |
| 23 · Compute Hire Bill | Form and record | Choose an approved agreement and period. The saved record shows days, rate and amount. |
| 24 · Hire Cost vs Owned Cost | List and record | Compare monthly approved bill totals with monthly owned costs. |
| 25 · Fleet Control Tower | List and record | Show deployment, due documents and next service by machine. |
| 26 · Owning and Operating Cost | Form and record | Record monthly costs and hours. The server calculates the total and hourly rate. |
| 27 · Replacement Candidates | List | Show the excess operating cost and the two source amounts for review. |
| 28 · Resource Capacity Heat-map | Board | Compare available and required counts over seven days. The board scrolls within its panel and keeps the resource column visible. |
| 29 · Shortage and Surplus | List | Show each daily shortfall or surplus with a signed balance. |
| 30 · Resource Plan Scenario | List and form | Record a scenario, machine category by equipment name, dates and demand. |
| Equipment 360 | Record | Scrollable tabs, QR, registration, papers, deployment, shift logs, diesel, maintenance, cost and change history. |
| Document renewal | Form | Scan a photo or select a file and submit it for review. Offline submissions use the existing device queue. |

## Changed files

| File | Change |
| --- | --- |
| `src/shared/fleet.js` | Defines routes, Telugu page names, visibility, numbering, report keys and QR record links. |
| `src/server/modules/plant/index.js` | Registers the four tables. |
| `src/server/modules/plant/home.js` | Includes approved job cards alongside earlier repairs on the Maintenance Dashboard. |
| `src/server/modules/plant/service.js` | Registers file and workflow handlers, checks project access and calculates one set of paper alerts. |
| `src/server/modules/plant/routes.js` | Mounts the equipment, document and associated register APIs with scope and replay checks. |
| `src/server/modules/plant/entries.js` | Reuses existing write checks, field errors and quantity parsing. |
| `src/server/modules/plant/actions.js` | Validates fleet entries, issues numbers, reviews actions and queues approved bills. |
| `src/server/modules/plant/pages.js` | Routes list and detail reads and includes the allocation warning. |
| `src/server/modules/plant/fleet.js` | Calculates costs, monthly comparisons, deployment, daily capacity and shortage rows. |
| `src/server/modules/plant/equipment.js` | Assembles scoped machine facts, tabs and audit history. |
| `src/server/modules/plant/documents.js` | Validates uploads, manages version changes and computes current expiry states. |
| `src/server/modules/core/files/service.js` | Shares file persistence with an internal demo-only PDF generator. Public uploads retain normal scanning and validation. |
| `src/server/modules/core/flags.js` | Enables the new switches in development, test and the demo company. |
| `src/server/modules/core/reports.js` | Extends server-verified print sign-offs to seven fleet reports. |
| `src/server/modules/ui/navigation.js` | Translates new menu destinations. |
| `src/client/modules/plant/index.js` | Adds the eleven page definitions. |
| `src/client/modules/plant/Operations.jsx` | Connects lists, records, exports, capacity board and machine drill-down. |
| `src/client/modules/plant/Register.jsx` | Adds maintenance and equipment shortcuts. |
| `src/client/modules/plant/EntryForm.jsx` | Extends the shared form for six new workflows and expired-document checks. |
| `src/client/modules/plant/Equipment360.jsx` | Adds the eight tabs, QR, alert, signed file access and renewal form. |
| `src/client/modules/plant/api.js` | Supplies equipment requests, offline document submission and report columns. |
| `src/client/modules/plant/labels.js` | Adds Telugu labels for fields, tabs, statuses and actions. |
| `src/client/modules/plant/plant.css` | Styles scrollable chips, compact details, status columns, expiry alerts and capacity cells using existing tokens. |
| `src/client/platform/api/client.js` | Accepts encoded machine IDs on equipment endpoints. |
| `src/client/platform/files/upload.js` | Uploads queued paper bytes before submitting their metadata using the same owner and key. |
| `src/client/platform/workdesk/RecordFiles.jsx` | Keeps queued machine papers out of the general loose-photo picker. |
| `seeds/demo/index.js` | Passes the configured file root to project seeding. |
| `seeds/demo/two-projects.js` | Uses the caller's file location for isolated demo services. |
| `seeds/demo/plant.js` | Provisions profiles, approved actions and nine sample PDF documents for the two demo projects. |
| `e2e/personal-fixture.js` | Seeds files in the isolated browser fixture. |
| `e2e/two-projects-fixture.js` | Keeps demo files with their corresponding browser server. |
| `e2e/plant-pages.spec.js` | Exercises all pages and forms, QR, signed downloads, tabs, document warnings, offline renewal and exports. |
| `tests/plant-routes.test.js` | Tests permissions, validation, project isolation, calculations, approval, renewal and Accounts posting. |
| `tests/demo-two-projects.test.js` | Verifies added rows, number issues and document audit events. |
| `tests/foundation-start.test.js` | Checks updated migration, switch and audit baselines. |
| `tests/foundation-files.test.js` | Counts the retried upload by request key in a database that also includes sample papers. |
| `docs/erp/DB_CHANGES.md` | Records the migration and rollback boundary. |
| `docs/erp/FLAGS.md` | Documents deployment defaults. |
| `docs/erp/NAMES_MAP.md` | Explains reused permission names, workflow types and assumptions. |
| `docs/erp/PERMISSION_BASELINE.json` | Grants cost review to machinery supervisors and managers, project leadership, directors and Accounts Managers. |

## Verification

| Check | Result |
| --- | --- |
| npm run migrate | Applied all 69 migrations to a fresh isolated demo database. |
| Upgrade from 077 | Applied only 20261221070000_plant_fleet to a temporary copy of the previous database. Preserved all 38 machine IDs, codes and project assignments, 12 earlier observations and 12 entries. The upgrade seed made 1,004 writes including audit. A second run wrote zero. Reapplying the SQL preserved counts, foreign keys and audit integrity. |
| npm run seed:demo | Second run wrote zero rows. Both Lakeview Residency and NH-44 Bridge Package have data. |
| npm run erp:migration-check | 59 passed. |
| npm run erp:db-lint | 162 tables checked. |
| npm run erp:db-check | Integrity, foreign keys, schema, 69 checksums and one company audit chain verified. |
| npm run erp:permission-audit | 474 method and path pairs, 32 roles and 112 permissions checked. |
| npm run lint and npm run typecheck | Both passed. |
| npm run build and npm run erp:bundle-budget | Both passed. The bundler printed existing dependency directive warnings. |
| Live server | Both project logins returned rows on all twelve pages and downloaded signed PDF files. Health, TC-2 and the Lakeview due list returned HTTP 200. TC-2 showed eight authorized tabs. |
| Dedicated screenshot run | Three Playwright projects passed. Mobile covered 360 and 390 px, tablet 768 px and desktop 1280 px. Tested normal and XL text, overflow, visible control dimensions, clipping and console errors. |
| Scan and offline entry | Decoded the actual TC-2 QR via the scanner on mobile and desktop. A TP-08 fitness renewal queued offline, synced after reconnection and left the current expiry warning visible pending approval. |
| Local implementation | Commit b2ac5d0. The source patch matches the commit byte for byte. |
| npm test | All 203 unit tests present at the start of this run and 294 Playwright tests passed. Includes the compact layout and shell visual review on all three projects. |
| Final unit suite | 205 passed, zero failed or skipped. The two extra cases check return and resubmission across the fleet forms and enforcement of the new switches and permissions. |
| npm run erp:route-check | 183 passed in the independent route run. |
| npx playwright test e2e/plant-pages.spec.js | 6 passed. Both the earlier operations and the new fleet and Equipment 360 cases passed on all three browser projects. |
| Review files | Verified the 116 PNG dimensions, ZIP contents and gallery controls, links, images and page width at 360 and 1280 px. |

## Scope and assumptions

- The attachments provided specifications. The referenced Step 07 design ZIP was unavailable. The layout follows the approved compact Machinery and workdesk patterns. The 116 captures below show 29 views at four widths. The table and chip strip scroll inside their own regions.
- The brief gives no replacement threshold. The review list uses monthly operating cost above owning cost and shows the excess. It makes no disposal decision. The comparison uses aggregate monthly totals. Capacity groups scenario demand by exact machine name and subtracts active allocations and open repairs. Previous deployment locations come from the allocation sequence.
- The example snapshot is dated 21 December 2026. Profiles and PDFs are illustrative. A missing registration value is shown as “Not recorded”. This is a viewing and document workflow. It does not introduce a separate profile editor.
- The local demo uses a separate database to preserve the previous workspace data. Browser tests used isolated databases, synthetic files and QR images. Physical device camera capture was not tested.
- The owner approved Machinery pages 19–30, Equipment 360 and document alerts for merge into GitHub main.

## Screenshots

| Screen | 360 × 740 | 390 × 844 | 768 × 1024 | 1280 desktop |
| --- | --- | --- | --- | --- |
| Maintenance Dashboard | [360 px](fresh-ui/078/maintenance-360.png) | [390 px](fresh-ui/078/maintenance-390.png) | [768 px](fresh-ui/078/maintenance-768.png) | [1280 px](fresh-ui/078/maintenance-1280.png) |
| PM Schedule | [360 px](fresh-ui/078/pm-schedule-360.png) | [390 px](fresh-ui/078/pm-schedule-390.png) | [768 px](fresh-ui/078/pm-schedule-768.png) | [1280 px](fresh-ui/078/pm-schedule-1280.png) |
| New service | [360 px](fresh-ui/078/pm-schedule-entry-360.png) | [390 px](fresh-ui/078/pm-schedule-entry-390.png) | [768 px](fresh-ui/078/pm-schedule-entry-768.png) | [1280 px](fresh-ui/078/pm-schedule-entry-1280.png) |
| Job Cards | [360 px](fresh-ui/078/job-cards-360.png) | [390 px](fresh-ui/078/job-cards-390.png) | [768 px](fresh-ui/078/job-cards-768.png) | [1280 px](fresh-ui/078/job-cards-1280.png) |
| New job card | [360 px](fresh-ui/078/job-cards-entry-360.png) | [390 px](fresh-ui/078/job-cards-entry-390.png) | [768 px](fresh-ui/078/job-cards-entry-768.png) | [1280 px](fresh-ui/078/job-cards-entry-1280.png) |
| Hire Agreements | [360 px](fresh-ui/078/hire-agreements-360.png) | [390 px](fresh-ui/078/hire-agreements-390.png) | [768 px](fresh-ui/078/hire-agreements-768.png) | [1280 px](fresh-ui/078/hire-agreements-1280.png) |
| New agreement | [360 px](fresh-ui/078/hire-agreements-entry-360.png) | [390 px](fresh-ui/078/hire-agreements-entry-390.png) | [768 px](fresh-ui/078/hire-agreements-entry-768.png) | [1280 px](fresh-ui/078/hire-agreements-entry-1280.png) |
| Compute Hire Bill | [360 px](fresh-ui/078/hire-bill-360.png) | [390 px](fresh-ui/078/hire-bill-390.png) | [768 px](fresh-ui/078/hire-bill-768.png) | [1280 px](fresh-ui/078/hire-bill-1280.png) |
| New hire bill | [360 px](fresh-ui/078/hire-bill-entry-360.png) | [390 px](fresh-ui/078/hire-bill-entry-390.png) | [768 px](fresh-ui/078/hire-bill-entry-768.png) | [1280 px](fresh-ui/078/hire-bill-entry-1280.png) |
| Hire Cost vs Owned Cost | [360 px](fresh-ui/078/hire-comparison-360.png) | [390 px](fresh-ui/078/hire-comparison-390.png) | [768 px](fresh-ui/078/hire-comparison-768.png) | [1280 px](fresh-ui/078/hire-comparison-1280.png) |
| Fleet Control Tower | [360 px](fresh-ui/079/fleet-tower-360.png) | [390 px](fresh-ui/079/fleet-tower-390.png) | [768 px](fresh-ui/079/fleet-tower-768.png) | [1280 px](fresh-ui/079/fleet-tower-1280.png) |
| Owning and Operating Cost | [360 px](fresh-ui/079/owning-cost-360.png) | [390 px](fresh-ui/079/owning-cost-390.png) | [768 px](fresh-ui/079/owning-cost-768.png) | [1280 px](fresh-ui/079/owning-cost-1280.png) |
| Monthly cost entry | [360 px](fresh-ui/079/owning-cost-entry-360.png) | [390 px](fresh-ui/079/owning-cost-entry-390.png) | [768 px](fresh-ui/079/owning-cost-entry-768.png) | [1280 px](fresh-ui/079/owning-cost-entry-1280.png) |
| Replacement Candidates | [360 px](fresh-ui/079/replacement-360.png) | [390 px](fresh-ui/079/replacement-390.png) | [768 px](fresh-ui/079/replacement-768.png) | [1280 px](fresh-ui/079/replacement-1280.png) |
| Resource Capacity Heat-map | [360 px](fresh-ui/079/capacity-360.png) | [390 px](fresh-ui/079/capacity-390.png) | [768 px](fresh-ui/079/capacity-768.png) | [1280 px](fresh-ui/079/capacity-1280.png) |
| Shortage and Surplus | [360 px](fresh-ui/079/shortage-surplus-360.png) | [390 px](fresh-ui/079/shortage-surplus-390.png) | [768 px](fresh-ui/079/shortage-surplus-768.png) | [1280 px](fresh-ui/079/shortage-surplus-1280.png) |
| Resource Plan Scenario | [360 px](fresh-ui/079/resource-plans-360.png) | [390 px](fresh-ui/079/resource-plans-390.png) | [768 px](fresh-ui/079/resource-plans-768.png) | [1280 px](fresh-ui/079/resource-plans-1280.png) |
| New resource plan | [360 px](fresh-ui/079/resource-plans-entry-360.png) | [390 px](fresh-ui/079/resource-plans-entry-390.png) | [768 px](fresh-ui/079/resource-plans-entry-768.png) | [1280 px](fresh-ui/079/resource-plans-entry-1280.png) |
| TC-2 · Details | [360 px](fresh-ui/080/tc2-details-360.png) | [390 px](fresh-ui/080/tc2-details-390.png) | [768 px](fresh-ui/080/tc2-details-768.png) | [1280 px](fresh-ui/080/tc2-details-1280.png) |
| TC-2 · Documents | [360 px](fresh-ui/080/tc2-documents-360.png) | [390 px](fresh-ui/080/tc2-documents-390.png) | [768 px](fresh-ui/080/tc2-documents-768.png) | [1280 px](fresh-ui/080/tc2-documents-1280.png) |
| TC-2 · Deployment | [360 px](fresh-ui/080/tc2-deployment-360.png) | [390 px](fresh-ui/080/tc2-deployment-390.png) | [768 px](fresh-ui/080/tc2-deployment-768.png) | [1280 px](fresh-ui/080/tc2-deployment-1280.png) |
| TC-2 · Shift logs | [360 px](fresh-ui/080/tc2-logs-360.png) | [390 px](fresh-ui/080/tc2-logs-390.png) | [768 px](fresh-ui/080/tc2-logs-768.png) | [1280 px](fresh-ui/080/tc2-logs-1280.png) |
| TC-2 · Diesel | [360 px](fresh-ui/080/tc2-diesel-360.png) | [390 px](fresh-ui/080/tc2-diesel-390.png) | [768 px](fresh-ui/080/tc2-diesel-768.png) | [1280 px](fresh-ui/080/tc2-diesel-1280.png) |
| TC-2 · Maintenance | [360 px](fresh-ui/080/tc2-maintenance-360.png) | [390 px](fresh-ui/080/tc2-maintenance-390.png) | [768 px](fresh-ui/080/tc2-maintenance-768.png) | [1280 px](fresh-ui/080/tc2-maintenance-1280.png) |
| TC-2 · Cost and rate | [360 px](fresh-ui/080/tc2-cost-360.png) | [390 px](fresh-ui/080/tc2-cost-390.png) | [768 px](fresh-ui/080/tc2-cost-768.png) | [1280 px](fresh-ui/080/tc2-cost-1280.png) |
| TC-2 · History | [360 px](fresh-ui/080/tc2-history-360.png) | [390 px](fresh-ui/080/tc2-history-390.png) | [768 px](fresh-ui/080/tc2-history-768.png) | [1280 px](fresh-ui/080/tc2-history-1280.png) |
| TP-08 · Fitness alert | [360 px](fresh-ui/080/tp08-expiry-360.png) | [390 px](fresh-ui/080/tp08-expiry-390.png) | [768 px](fresh-ui/080/tp08-expiry-768.png) | [1280 px](fresh-ui/080/tp08-expiry-1280.png) |
| TP-08 · Renew fitness | [360 px](fresh-ui/080/tp08-renew-360.png) | [390 px](fresh-ui/080/tp08-renew-390.png) | [768 px](fresh-ui/080/tp08-renew-768.png) | [1280 px](fresh-ui/080/tp08-renew-1280.png) |
| TP-08 · Allocation warning | [360 px](fresh-ui/080/tp08-allocation-360.png) | [390 px](fresh-ui/080/tp08-allocation-390.png) | [768 px](fresh-ui/080/tp08-allocation-768.png) | [1280 px](fresh-ui/080/tp08-allocation-1280.png) |

Visual approval: approved by the owner
