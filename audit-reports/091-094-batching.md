# Batching Plant · 091–094

## Back end

### Storage and migration

Both scripts belong to migration `20261221120000_rmc_operations`. The up script adds five tables, links three existing registers and registers the new pages, flags and approval matrix. The down script restores the previous menu and removes the new schema. Use rollback before accepting live entries. Preserve subsequent approvals and evidence by rolling forward.

| Table | Change |
| --- | --- |
| rmc_plants | A project’s plant name, output per hour and mixer size |
| rmc_mix_designs | MIX number, grade and kilogram quantities per m³ of cement, 20 mm and 10 mm aggregate, M-sand and admixture |
| rmc_rates | Internal rate in integer paise per m³ by project, grade and effective date |
| rmc_pour_machines | Project, pour and selected mixer or pump, with a unique machine per pour |
| rmc_ticket_events | One timestamp and actor per ticket step |
| rmc_pours | Plant, site, mix, primary mixer, placement, slump, slot and production state |
| rmc_batches | Approval, plant, mix, pour and measured quantities in thousandths. Retains existing cost and material columns |
| rmc_tickets | Plant, pour, batch, equipment, fleet number, driver, state, trip times, slump, cubes, temperature, four disposition quantities, reason and second file. Unique active ticket per mixer |
| wf_definitions | Active RMC_REQUISITION chain. The site engineer submits, then QC, PM and Plant sign in order |
| ui_navigation_entries | Adds Control immediately after Plant home and makes all eleven register pages visible to entitled roles |
| core_feature_flags | Defaults for three switches with development and test enablement. Demo provisioning enables the company flags |

### Services

The table lists the 57 new method and path pairs under `/api/v1`. Every write checks the actor and project before transactional idempotency replay. The store audits versioned writes. Requests, batches, tickets and masters use the shared workflow, including the existing task decision and final approval hooks.

| Method and path | Purpose |
| --- | --- |
| `GET /rmc/production/board` | Production Schedule · Read the production board |
| `GET /rmc/mix-designs/check` | Mix Designs · Check the material weights of a proposed mix |
| `GET /rmc/board` | Ticket Receipt at Site · Group deliveries into the plant’s lanes for a day |
| `GET /rmc/reports/mixer-trips` | Delivery Tickets · Summarise trips, average turn, volume and rejections by mixer |
| `GET /rmc/requisitions/:id/plan` | Concrete Requisitions · Calculate loads, plant time, material totals and machine warnings |
| `GET /rmc/tickets/by-code` | Ticket Receipt at Site · Look up a ticket by code |
| `POST /rmc/tickets/:id/arrive` | Ticket Receipt at Site · Record a truck’s arrival |
| `POST /rmc/tickets/:id/receive` | Ticket Receipt at Site · Save the quantities, measurements and delivery photos |
| `POST /rmc/tickets/:id/reject` | Ticket Receipt at Site · Record a rejection and its reason |
| `POST /rmc/tickets/:id/events` | Ticket Receipt at Site · Record the next timed truck event and the person responsible |
| `GET /rmc/delivery-tickets/by-code` | Ticket Receipt at Site · Look up a ticket by code |
| `POST /rmc/delivery-tickets/:id/arrive` | Ticket Receipt at Site · Record a truck’s arrival |
| `POST /rmc/delivery-tickets/:id/receive` | Ticket Receipt at Site · Save the quantities, measurements and delivery photos |
| `POST /rmc/delivery-tickets/:id/reject` | Ticket Receipt at Site · Record a rejection and its reason |
| `POST /rmc/delivery-tickets/:id/events` | Ticket Receipt at Site · Record the next timed truck event and the person responsible |
| `POST /rmc/requisitions/:id/schedule` | Concrete Requisitions · Release an approved request to the production slot |
| `POST /rmc/requisitions/:id/close` | Concrete Requisitions · Close the selected pour |
| `PUT /rmc/requisitions/:id/machines` | Concrete Requisitions · Save the selected mixers and pumps |
| `GET /rmc/control` | Plant control room · List project records |
| `GET /rmc/control/:id` | Plant control room · Read a single record |
| `GET /rmc/plants` | Batching Plants · List project records |
| `GET /rmc/plants/:id` | Batching Plants · Read a single record |
| `POST /rmc/plants` | Batching Plants · Create a record |
| `PATCH /rmc/plants/:id` | Batching Plants · Update an editable record |
| `POST /rmc/plants/:id/submit` | Batching Plants · Send a record for approval |
| `GET /rmc/mix-designs` | Mix Designs · List project records |
| `GET /rmc/mix-designs/:id` | Mix Designs · Read a single record |
| `POST /rmc/mix-designs` | Mix Designs · Create a record |
| `PATCH /rmc/mix-designs/:id` | Mix Designs · Update an editable record |
| `POST /rmc/mix-designs/:id/submit` | Mix Designs · Send a record for approval |
| `GET /rmc/requisitions` | Concrete Requisitions · List project records |
| `GET /rmc/requisitions/:id` | Concrete Requisitions · Read a single record |
| `POST /rmc/requisitions` | Concrete Requisitions · Create a record |
| `PATCH /rmc/requisitions/:id` | Concrete Requisitions · Update an editable record |
| `POST /rmc/requisitions/:id/submit` | Concrete Requisitions · Send a record for approval |
| `GET /rmc/production` | Production Schedule · List project records |
| `GET /rmc/production/:id` | Production Schedule · Read a single record |
| `GET /rmc/batches` | Batch Records · List project records |
| `GET /rmc/batches/:id` | Batch Records · Read a single record |
| `POST /rmc/batches` | Batch Records · Create a record |
| `PATCH /rmc/batches/:id` | Batch Records · Update an editable record |
| `POST /rmc/batches/:id/submit` | Batch Records · Send a record for approval |
| `GET /rmc/delivery-tickets` | Delivery Tickets · List project records |
| `GET /rmc/delivery-tickets/:id` | Delivery Tickets · Read a single record |
| `POST /rmc/delivery-tickets` | Delivery Tickets · Make a ticket and start its approval |
| `GET /rmc/receipt` | Ticket Receipt at Site · List project records |
| `GET /rmc/receipt/:id` | Ticket Receipt at Site · Read a single record |
| `GET /rmc/consumption` | Theoretical vs Actual Consumption · List project records |
| `GET /rmc/consumption/:id` | Theoretical vs Actual Consumption · Read a single record |
| `GET /rmc/costing` | Batching Plant Costing · List project records |
| `GET /rmc/costing/:id` | Batching Plant Costing · Read a single record |
| `GET /rmc/cost-report` | Cost per m³ by Grade · Summarise the selected month by grade |
| `GET /rmc/transfer-rates` | Internal Transfer Rates · List project records |
| `GET /rmc/transfer-rates/:id` | Internal Transfer Rates · Read a single record |
| `POST /rmc/transfer-rates` | Internal Transfer Rates · Create a record |
| `PATCH /rmc/transfer-rates/:id` | Internal Transfer Rates · Update an editable record |
| `POST /rmc/transfer-rates/:id/submit` | Internal Transfer Rates · Send a record for approval |

| Existing service | Integration |
| --- | --- |
| GET /workflow/protocol | Returns the named matrix preview when preview=1, docType=RMC_REQUISITION and projectId are present. Record approvals still use the original protocol |
| POST /workflow/tasks/:id/act | Applies decisions as the named reviewer. The maker can edit a draft or a returned request. Approved requisition fields are locked |
| GET /rmc/register | Includes both legacy RMC_POUR and current RMC_REQUISITION records and hides unapproved new batch volumes |
| GET /rmc/home | Routes Requests waiting to the Control approval chip and leaves the restricted register summary with its original roles |
| GET /ui/launchpad | Shows site-only users their open delivery count and late trucks, scoped by project |
| GET /ui/qr/resolve | Resolves rmc_ticket record codes through file permissions |
| POST /core/files/uploads | Uses the existing upload, chunk and finish APIs for DELIVERY photos |
| GET /core/record-files | Reads the two attached proof images under the scoped rmc_ticket resolver |
| POST /core/report-signoffs | Rechecks register scope, feature flag, row count and individual approval reference before signing a print-kit download |

### Permissions and switches

- The existing ff.rmc.register and ff.rmc.p2002 gates protect Plant home, Control and the existing registers. ff.rmc.p2003 enables setup and production scheduling, ff.rmc.p2004 enables charges and rates, and ff.rmc.p2005 enables the board, receipts and trips.
- rmc.requisition.view and rmc.ticket.view add site engineers and QC to operational views. rmc.register.view still protects general registers. BPIC retains rmc.batch.create for setup, batches and tickets.
- rmc.requisition.create and rmc.ticket.receive allow SE, PMSUP and BPIC to record site work. rmc.requisition.schedule allows BPIC and PLANTMGR to allocate, release and close. rmc.cost.create permits rate entry for BPIC and PLANTMGR. rmc.cost.view includes management and Accounts.
- RMC_PLANT, RMC_MIX, RMC_RATE and RMC_TICKET use the existing non-monetary project chain. RMC_BATCH uses the monetary project chain. On approval, rmc.batch.approved sends the charge to core_posting_queue once. The costing page compares actual cost with the applicable dated transfer rate.
- Historical approvals keep their original steps. New requests show Site, QC, PM and Plant with actual reviewer names. No new approver is hard-coded into the phone UI.

### Server verification

The 12 batching tests cover calculations, warnings, matrix preview, project restrictions, flags, all page reads, edits, approvals, posting, duplicate-truck refusal, trip averaging, receipt and rejection, proof linkage, stale writes and replay. They include a denied call, malformed project and wrong-project call for all 57 method and path pairs.

The upgrade test used a separately seeded copy of 090. It verified up, no-op replay, down before use, up again and two seed runs. The seven previous pours, 60 batches and seven tickets retained their IDs and numbers. The original approval statuses and cycles, audit chain and foreign keys were checked. Both the upgrade and a fresh install produced zero writes on the second seed.

| Demonstration | Lakeview Residency | NH-44 Bridge Package |
| --- | ---: | ---: |
| Open requests | 5 | 5 |
| Waiting for approval | 2 | 3 |
| Concrete on 18 Dec 2026 | 186 m³ | 226 m³ |
| Mixers out | 3 | 4 |
| Uncosted batches retained for the month-close check | 1 | 1 |

The Lakeview podium pour uses 36 m³ of M30. At 60 m³/h with a 7 m³ mixer the plan gives 6 loads and 36 minutes. The store requirement is 12,600 kg cement, 24,480 kg of 20 mm, 15,120 kg of 10 mm, 27,360 kg of sand and 126 kg admixture. TM-3 fitness ends on 28 December, before the 30 December pour. NH-44 ticket DT-0398 has been at site for 52 minutes without a photo at the demo snapshot.

## Screens

At 360 px the 090 build had four filtered drill-downs and no standalone operational forms or planning board. The old drill-downs remain available. The new mobile pages wrap status and measurements, split long forms into sections and use the existing five-slot navigation. Wider registers combine the list and record. The control room places the queue beside the selected plan and shows a day board below.

| Prompt | Screen | Pattern and work |
| --- | --- | --- |
| 091 | Batching Plants | List, record and form for capacity and output |
| 091 | Mix Designs | List, record and five-material form with server mix check |
| 091, 093 | Concrete Requisitions | List, record and phone form with named approval preview and offline submission |
| 091 | Production Schedule | Time-ordered list and record of approved pours with a link to the batch plan |
| 091 | Batch Records | List, record and form for actual materials, tolerance and cost |
| 091, 094 | Delivery Tickets | List, record and dispatch form with operator, selected mixer, batch and printed ticket |
| 092, 094 | Ticket Receipt at Site | Record, QR lookup, truck step bar and evidence form |
| 092 | Theoretical vs Actual Consumption | Batch list with measured quantities and variance for each material |
| 092 | Batching Plant Costing | Record of approved and imported costs, applicable transfer rate and difference |
| 092 | Cost per m³ by Grade | Monthly grade report weighted by measured volume, with uncosted loads explicitly excluded and totals marked provisional |
| 092 | Internal Transfer Rates | Effective-date master with submission and approval |
| 093, 094 | Plant control room | Approval queue, batch plan, Machinery warnings, release, print and live delivery lanes |
| 094 | Plant home and trips | Site delivery cards and a mixer report with a date range |

Offline submission uses owner-bound IndexedDB entries. Open the site workspace with a connection to load permitted project choices and tickets. Site reads are kept in session memory. Pending writes and photos survive a reload. GPS coordinates depend on device permission and availability. When location is unavailable the photo box says so. Conflict review compares the saved and phone versions. A closed ticket cannot be overwritten.

A ticket enters Dispatched on creation. Approval permits departure. A site user may record arrival and unload steps separately. If a receipt is the first report of a missing step, it records that step with the receipt time. Return to plant or the next departure supplies the turn time. Until one is available the report shows Awaiting return. The 18 December fixture has open trucks and no completed turn. Tests cover both turn calculations.

### Files changed

| File | Responsibility |
| --- | --- |
| `docs/erp/DB_CHANGES.md` | Document the operations migration and rollback |
| `docs/erp/FLAGS.md` | Describe the new batching switches |
| `docs/erp/NAMES_MAP.md` | Map the new document types and permissions |
| `docs/erp/PERMISSION_BASELINE.json` | Assign production, site, delivery and cost permissions |
| `e2e/rmc-control.spec.js` | Check the control queue, plans, matrix and offline request |
| `e2e/rmc-delivery.spec.js` | Check lanes, late photos, QR, receipt and conflict resolution |
| `e2e/rmc-home.spec.js` | Follow the Requests waiting shortcut into Control |
| `e2e/rmc-pages.spec.js` | Exercise all eleven pages, records, forms and trip report |
| `e2e/rmc-review.js` | Check layouts and collect review screenshots at four widths |
| `migrations/20261221120000_rmc_operations.down.sql` | Reverse the operations migration and restore dashboard navigation |
| `migrations/20261221120000_rmc_operations.up.sql` | Add the registers, relationships, event log, switches and approval chain |
| `scripts/permission-audit.mjs` | Include the operations endpoints in the route inventory |
| `seeds/demo/mdm.js` | Classify demo mixers and pumps within the existing fleet |
| `seeds/demo/rmc.js` | Populate dated mixes, selected machines, plans, trips and approvals |
| `src/client/modules/rmc/Actions.jsx` | Connect dashboard shortcuts to the operational pages |
| `src/client/modules/rmc/Control.jsx` | Display the queue, release controls, plant plan and equipment warnings |
| `src/client/modules/rmc/Delivery.jsx` | Render the board, step history, receipt form and photo evidence |
| `src/client/modules/rmc/Entry.jsx` | Build record forms with the named approval preview |
| `src/client/modules/rmc/Operations.jsx` | Coordinate register loading, record detail, actions and print |
| `src/client/modules/rmc/Tools.jsx` | Share form, table and report helpers |
| `src/client/modules/rmc/home/RmcHomePage.jsx` | Show site deliveries on the restricted dashboard |
| `src/client/modules/rmc/home/homeConfig.js` | Point Requests waiting at the approval queue |
| `src/client/modules/rmc/index.js` | Register operational pages with the client |
| `src/client/modules/rmc/labels.js` | Provide translated batching labels |
| `src/client/modules/rmc/operations.css` | Lay out the compact forms, lists, plan and lane cards |
| `src/client/modules/rmc/site.js` | Cache site reads for the current session and queue offline work |
| `src/client/platform/api/client.js` | Allow encoded batching record identifiers in API calls |
| `src/client/platform/device/syncQueue.js` | Order pending site actions by time and version |
| `src/client/platform/files/upload.js` | Upload proof photos before sending a queued site action |
| `src/client/platform/workdesk/RecordFiles.jsx` | Separate batching submissions from standalone camera images |
| `src/server/modules/core/flags.js` | Register the three operational defaults |
| `src/server/modules/core/reports.js` | Validate live scope, counts and sign-off references for exports |
| `src/server/modules/rmc/close.js` | Exclude pending batches from the close calculation |
| `src/server/modules/rmc/delivery.js` | Enforce truck availability, event order, receipt evidence and turn calculations |
| `src/server/modules/rmc/home.js` | Link the queue and count approved production on Plant home |
| `src/server/modules/rmc/index.js` | Declare the additional batching tables |
| `src/server/modules/rmc/operations.js` | Validate and persist masters, requests, schedules and production |
| `src/server/modules/rmc/plan.js` | Calculate plan quantities and machinery warnings |
| `src/server/modules/rmc/reads.js` | Build scoped operational lists, details, site totals and report rows |
| `src/server/modules/rmc/routes.js` | Mount the project endpoints and actions |
| `src/server/modules/rmc/scope.js` | Apply project, role, flag and data validation rules |
| `src/server/modules/rmc/service.js` | Extend existing register reads and workflow integration |
| `src/server/modules/ui/navigation.js` | Show only the permitted plant and site pages |
| `src/server/modules/ui/routes.js` | Use a limited launchpad summary for site users |
| `src/server/platform/workflow/chains.js` | Add the QC, PM and Plant approval sequence |
| `src/server/platform/workflow/service.js` | Expose the project’s named requisition approval preview |
| `src/shared/rmcPages.js` | Share page names, paths, permissions, switches and materials |
| `tests/demo-two-projects.test.js` | Verify demo rows and project totals |
| `tests/foundation-auth.test.js` | Check the updated user count with the QC reviewer |
| `tests/foundation-start.test.js` | Verify the migration count, defaults and repeatable seed |
| `tests/rmc-batch-plan.test.js` | Check the example plan and machine warnings |
| `tests/rmc-delivery-lanes.test.js` | Verify lane transitions, receipt evidence, turn calculations and duplicate refusal |
| `tests/rmc-routes.test.js` | Exercise all register endpoints, approval actions and access boundaries |

## Verification

| Check | Result |
| --- | --- |
| npm run migrate and erp:db-check | Passed. Verified 77 migration checksums, integrity, schema, foreign keys and the company audit chain. |
| npm run seed:demo, twice | 58,289 rows including audit, then zero. Upgrading a seeded 090 database added 944 rows, then zero on replay. |
| npm run erp:migration-check | 59 passed. No failures or skips. |
| npm run erp:db-lint | 187 tables checked. |
| npm run erp:permission-audit | 558 registered method and path pairs, 34 roles, 122 permissions. |
| node --test tests/rmc-*.test.js | 12 passed. No failures or skips. |
| npm run lint and npm run typecheck | Both passed. |
| npm run build and bundle budget | Build passed with 2,840 modules. All bundles within the configured limits. |
| Live API | Health and database OK. Two plant users read all twelve operational pages. Two site users read their project queue, requests and receipts. Named PMs matched their projects. |
| Implementation | Local commit 388a542. The patch matches the source diff against 65484c8 and passed the reverse application check. |
| npx playwright test e2e/rmc-{pages,control,delivery}.spec.js | 12 passed on mobile, tablet and desktop. Mobile exercised 360 and 390 px. Includes the offline conflict with a second device, receipt photos, board lanes, document downloads, named request approvals, normal and XL text, touch sizes, overflow and console checks. |
| npm run erp:route-check | All 210 checks passed across mobile, tablet and desktop in 20.9 minutes. |
| Scanner | The live site scanner decoded DT-0412’s rendered QR at 360 and 1280 px. Both lookups returned HTTP 200 and opened the same ticket. |
| Review package | Checked 156 PNG dimensions, 159 ZIP entries, image loading, links, layout and gallery controls at 360 and 1280 px. |
| npm test | 247 unit tests and 324 Playwright tests passed with zero failures. The full run covers the compact layout and shell visual checks on all three browser projects. |

### Review notes

The four Markdown briefs were supplied without the Step 08 picture ZIP. The review uses the shared kit, design tokens and written layout instructions. Visual matching to the referenced PNGs remains unverified. The demo assigns existing generic machinery to transit mixer and pump classes to preserve the 38-machine fleet. The print kit reuses the existing Plant sign-off settings for registers and the document history for individual approvals. The owner approved 091–094 and requested the merge into GitHub main.

## Screenshots

| Screen | 360 × 740 | 390 × 844 | 768 × 1024 | 1280 desktop |
| --- | --- | --- | --- | --- |
| Batching Plants | [360 px](fresh-ui/091/plants-360.png) | [390 px](fresh-ui/091/plants-390.png) | [768 px](fresh-ui/091/plants-768.png) | [1280 px](fresh-ui/091/plants-1280.png) |
| Batching Plants · Record | [360 px](fresh-ui/091/plants-record-360.png) | [390 px](fresh-ui/091/plants-record-390.png) | [768 px](fresh-ui/091/plants-record-768.png) | [1280 px](fresh-ui/091/plants-record-1280.png) |
| Batching Plants · Entry | [360 px](fresh-ui/091/plants-new-360.png) | [390 px](fresh-ui/091/plants-new-390.png) | [768 px](fresh-ui/091/plants-new-768.png) | [1280 px](fresh-ui/091/plants-new-1280.png) |
| Mix Designs | [360 px](fresh-ui/091/mix-designs-360.png) | [390 px](fresh-ui/091/mix-designs-390.png) | [768 px](fresh-ui/091/mix-designs-768.png) | [1280 px](fresh-ui/091/mix-designs-1280.png) |
| Mix Designs · Record | [360 px](fresh-ui/091/mix-designs-record-360.png) | [390 px](fresh-ui/091/mix-designs-record-390.png) | [768 px](fresh-ui/091/mix-designs-record-768.png) | [1280 px](fresh-ui/091/mix-designs-record-1280.png) |
| Mix Designs · Entry | [360 px](fresh-ui/091/mix-designs-new-360.png) | [390 px](fresh-ui/091/mix-designs-new-390.png) | [768 px](fresh-ui/091/mix-designs-new-768.png) | [1280 px](fresh-ui/091/mix-designs-new-1280.png) |
| Concrete Requisitions | [360 px](fresh-ui/091/requisitions-360.png) | [390 px](fresh-ui/091/requisitions-390.png) | [768 px](fresh-ui/091/requisitions-768.png) | [1280 px](fresh-ui/091/requisitions-1280.png) |
| Concrete Requisitions · Record | [360 px](fresh-ui/091/requisitions-record-360.png) | [390 px](fresh-ui/091/requisitions-record-390.png) | [768 px](fresh-ui/091/requisitions-record-768.png) | [1280 px](fresh-ui/091/requisitions-record-1280.png) |
| Production Schedule | [360 px](fresh-ui/091/production-360.png) | [390 px](fresh-ui/091/production-390.png) | [768 px](fresh-ui/091/production-768.png) | [1280 px](fresh-ui/091/production-1280.png) |
| Production Schedule · Record | [360 px](fresh-ui/091/production-record-360.png) | [390 px](fresh-ui/091/production-record-390.png) | [768 px](fresh-ui/091/production-record-768.png) | [1280 px](fresh-ui/091/production-record-1280.png) |
| Batch Records | [360 px](fresh-ui/091/batches-360.png) | [390 px](fresh-ui/091/batches-390.png) | [768 px](fresh-ui/091/batches-768.png) | [1280 px](fresh-ui/091/batches-1280.png) |
| Batch Records · Record | [360 px](fresh-ui/091/batches-record-360.png) | [390 px](fresh-ui/091/batches-record-390.png) | [768 px](fresh-ui/091/batches-record-768.png) | [1280 px](fresh-ui/091/batches-record-1280.png) |
| Batch Records · Entry | [360 px](fresh-ui/091/batches-new-360.png) | [390 px](fresh-ui/091/batches-new-390.png) | [768 px](fresh-ui/091/batches-new-768.png) | [1280 px](fresh-ui/091/batches-new-1280.png) |
| Delivery Tickets | [360 px](fresh-ui/091/delivery-tickets-360.png) | [390 px](fresh-ui/091/delivery-tickets-390.png) | [768 px](fresh-ui/091/delivery-tickets-768.png) | [1280 px](fresh-ui/091/delivery-tickets-1280.png) |
| Delivery Tickets · Record | [360 px](fresh-ui/091/delivery-tickets-record-360.png) | [390 px](fresh-ui/091/delivery-tickets-record-390.png) | [768 px](fresh-ui/091/delivery-tickets-record-768.png) | [1280 px](fresh-ui/091/delivery-tickets-record-1280.png) |
| Delivery Tickets · Entry | [360 px](fresh-ui/091/delivery-tickets-new-360.png) | [390 px](fresh-ui/091/delivery-tickets-new-390.png) | [768 px](fresh-ui/091/delivery-tickets-new-768.png) | [1280 px](fresh-ui/091/delivery-tickets-new-1280.png) |
| Ticket Receipt at Site | [360 px](fresh-ui/092/receipt-360.png) | [390 px](fresh-ui/092/receipt-390.png) | [768 px](fresh-ui/092/receipt-768.png) | [1280 px](fresh-ui/092/receipt-1280.png) |
| Ticket Receipt at Site · Record | [360 px](fresh-ui/092/receipt-record-360.png) | [390 px](fresh-ui/092/receipt-record-390.png) | [768 px](fresh-ui/092/receipt-record-768.png) | [1280 px](fresh-ui/092/receipt-record-1280.png) |
| Theoretical vs Actual Consumption | [360 px](fresh-ui/092/consumption-360.png) | [390 px](fresh-ui/092/consumption-390.png) | [768 px](fresh-ui/092/consumption-768.png) | [1280 px](fresh-ui/092/consumption-1280.png) |
| Theoretical vs Actual Consumption · Record | [360 px](fresh-ui/092/consumption-record-360.png) | [390 px](fresh-ui/092/consumption-record-390.png) | [768 px](fresh-ui/092/consumption-record-768.png) | [1280 px](fresh-ui/092/consumption-record-1280.png) |
| Batching Plant Costing | [360 px](fresh-ui/092/costing-360.png) | [390 px](fresh-ui/092/costing-390.png) | [768 px](fresh-ui/092/costing-768.png) | [1280 px](fresh-ui/092/costing-1280.png) |
| Batching Plant Costing · Record | [360 px](fresh-ui/092/costing-record-360.png) | [390 px](fresh-ui/092/costing-record-390.png) | [768 px](fresh-ui/092/costing-record-768.png) | [1280 px](fresh-ui/092/costing-record-1280.png) |
| Cost per m³ by Grade | [360 px](fresh-ui/092/cost-report-360.png) | [390 px](fresh-ui/092/cost-report-390.png) | [768 px](fresh-ui/092/cost-report-768.png) | [1280 px](fresh-ui/092/cost-report-1280.png) |
| Cost per m³ by Grade · Record | [360 px](fresh-ui/092/cost-report-record-360.png) | [390 px](fresh-ui/092/cost-report-record-390.png) | [768 px](fresh-ui/092/cost-report-record-768.png) | [1280 px](fresh-ui/092/cost-report-record-1280.png) |
| Internal Transfer Rates | [360 px](fresh-ui/092/transfer-rates-360.png) | [390 px](fresh-ui/092/transfer-rates-390.png) | [768 px](fresh-ui/092/transfer-rates-768.png) | [1280 px](fresh-ui/092/transfer-rates-1280.png) |
| Internal Transfer Rates · Record | [360 px](fresh-ui/092/transfer-rates-record-360.png) | [390 px](fresh-ui/092/transfer-rates-record-390.png) | [768 px](fresh-ui/092/transfer-rates-record-768.png) | [1280 px](fresh-ui/092/transfer-rates-record-1280.png) |
| Internal Transfer Rates · Entry | [360 px](fresh-ui/092/transfer-rates-new-360.png) | [390 px](fresh-ui/092/transfer-rates-new-390.png) | [768 px](fresh-ui/092/transfer-rates-new-768.png) | [1280 px](fresh-ui/092/transfer-rates-new-1280.png) |
| Request queue | [360 px](fresh-ui/093/control-360.png) | [390 px](fresh-ui/093/control-390.png) | [768 px](fresh-ui/093/control-768.png) | [1280 px](fresh-ui/093/control-1280.png) |
| Batch plan and equipment | [360 px](fresh-ui/093/plan-360.png) | [390 px](fresh-ui/093/plan-390.png) | [768 px](fresh-ui/093/plan-768.png) | [1280 px](fresh-ui/093/plan-1280.png) |
| Ask for concrete | [360 px](fresh-ui/093/ask-360.png) | [390 px](fresh-ui/093/ask-390.png) | [768 px](fresh-ui/093/ask-768.png) | [1280 px](fresh-ui/093/ask-1280.png) |
| Named approval steps | [360 px](fresh-ui/093/chain-360.png) | [390 px](fresh-ui/093/chain-390.png) | [768 px](fresh-ui/093/chain-768.png) | [1280 px](fresh-ui/093/chain-1280.png) |
| Queued request | [360 px](fresh-ui/093/offline-360.png) | [390 px](fresh-ui/093/offline-390.png) | [768 px](fresh-ui/093/offline-768.png) | [1280 px](fresh-ui/093/offline-1280.png) |
| Delivery board | [360 px](fresh-ui/094/board-360.png) | [390 px](fresh-ui/094/board-390.png) | [768 px](fresh-ui/094/board-768.png) | [1280 px](fresh-ui/094/board-1280.png) |
| Site dashboard | [360 px](fresh-ui/094/site-home-360.png) | [390 px](fresh-ui/094/site-home-390.png) | [768 px](fresh-ui/094/site-home-768.png) | [1280 px](fresh-ui/094/site-home-1280.png) |
| Ticket QR | [360 px](fresh-ui/094/ticket-qr-360.png) | [390 px](fresh-ui/094/ticket-qr-390.png) | [768 px](fresh-ui/094/ticket-qr-768.png) | [1280 px](fresh-ui/094/ticket-qr-1280.png) |
| Receive truck | [360 px](fresh-ui/094/receive-360.png) | [390 px](fresh-ui/094/receive-390.png) | [768 px](fresh-ui/094/receive-768.png) | [1280 px](fresh-ui/094/receive-1280.png) |
| Ticket and pour photos | [360 px](fresh-ui/094/photos-360.png) | [390 px](fresh-ui/094/photos-390.png) | [768 px](fresh-ui/094/photos-768.png) | [1280 px](fresh-ui/094/photos-1280.png) |
| Received load | [360 px](fresh-ui/094/received-360.png) | [390 px](fresh-ui/094/received-390.png) | [768 px](fresh-ui/094/received-768.png) | [1280 px](fresh-ui/094/received-1280.png) |
| Transit mixer trips | [360 px](fresh-ui/094/trips-360.png) | [390 px](fresh-ui/094/trips-390.png) | [768 px](fresh-ui/094/trips-768.png) | [1280 px](fresh-ui/094/trips-1280.png) |

Visual approval: approved by the owner
