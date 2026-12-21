# 088 · Machinery module check

## Server

The new database work is in 20261221100000_machine_types and 20261221101000_plant_master. The first adds mdm_items.machine_type. The second adds the fleet fields, extended profile, paper rules, pending details and recurring plans. [Machine Master](087-machine-master.md) lists every affected API and table. [Batching](089-rmc-demo.md) covers the subsequent migration.

| Change | Migration | API under /api/v1/plant | Test | Result |
| --- | --- | --- | --- | --- |
| Fuel slip ties to the issue | 20261221080000_plant_shifts_rates | GET fuel/matching, fuel/reconciliation | plant-routes · captured dip and Stores link | Pass |
| Independent verification and certification | 20261221080000_plant_shifts_rates | GET logs/:id/history, workflow task actions | plant-routes · meter evidence and independent certification | Pass |
| Monthly rate publication | 20261221080000_plant_shifts_rates | POST machine-rates/send-to-library and monthly scheduler | plant-routes · closed costs and single source | Pass |
| Class prefix and fleet number | 20261221100000_machine_types and 20261221101000_plant_master | POST equipment, GET /api/v1/core/numbering/preview | plant-master · concurrent creates, replay and collision | Pass |
| Invoice, warranty and hire papers | 20261221070000_plant_fleet and 20261221101000_plant_master | GET and POST equipment/:id/documents | plant-master and plant-routes · checklist, renewal, historical files | Pass |
| Service and job evidence | 20261221101000_plant_master | GET and POST pm/plans, GET pm/due, POST job-cards/:id/files | plant-master · intervals, revision and job evidence | Pass |
| Reports and signatures | 20261221091000_plant_reports | GET reports and reports/:key | plantReports, live walk, Excel and PDF | Pass |

## Checks

- A fresh database applied 75 migrations. Two demo seeds wrote 57,333 and then zero changes including audit entries. Database integrity, foreign keys, migration checksums and the company audit chain passed. Database lint checked 182 tables. This repository has no erp:schema-diff command.
- Permission audit verified 497 registered method and path pairs, 34 roles and 115 permissions. Migration checks passed 59 of 59. The full API smoke walk passed.
- Token generation, lint, type checking, production build and bundle budget passed. The clean npm test rerun passed all 235 unit and integration tests. The project manager's Needs You expectation now counts two pending Lakeview pours.
- Playwright used isolated copies of the real seeded databases and a built client for the personal fixtures. The route checks also used the normal Vite servers. All 24 focused Machinery and icon checks passed, covering 360, 390, 768 and 1280 px, enlarged text, document width, touch targets and browser errors.
- The wider Playwright run covered 309 cases in two groups. Of 111 non-route tests, 109 passed initially. Two mobile shell tests started before the separate demo shell page had been built. Both passed after building it and on the final npm test rerun. Of 198 route tests, 197 passed initially. The tablet photo remained queued beyond the 15-second assertion. That test passed twice unchanged, with the same server and a fresh database. The cause of the delay remains unconfirmed.
- All seven phone groups passed again with screenshot capture enabled. The review includes 78 views at each of 360, 390 and 1280 px and one tablet Home capture.

Three migrations applied to a copy of the earlier demo. The audit chain remained valid and 38 of 38 asset codes were preserved. The second upgrade seed wrote zero rows. The server walk included live tile counts, approval, register and project restrictions, service due, fuel, rates, rent and all 17 report definitions.

## Layout review

All 28 operational and fleet routes plus the two dashboard registers are included, alongside Home, the linked record detail, Machine rates and Machinery reports. Each uses a workdesk pattern. Gantt uses the timeline inside the register. The original Step 07 reference PNGs were absent from the repository and attachments, so a direct reference-image comparison was unavailable. The [390 px home](fresh-ui/17-plant/home-390.png), [tablet](fresh-ui/17-plant/home-768.png) and [desktop](fresh-ui/17-plant/home-1280.png) are available for owner review. The shared kit, wordmark and five bottom actions were preserved.

| Screen | Pattern | Phone | Desktop |
| --- | --- | --- | --- |
| /plant/home | Dashboard | [360](fresh-ui/17-plant/home-360.png) · [390](fresh-ui/17-plant/home-390.png) | [1280](fresh-ui/17-plant/home-1280.png) |
| /plant/dashboard | Dashboard | [360](fresh-ui/17-plant/dashboard-360.png) · [390](fresh-ui/17-plant/dashboard-390.png) | [1280](fresh-ui/17-plant/dashboard-1280.png) |
| /plant/maintenance | Dashboard | [360](fresh-ui/17-plant/maintenance-360.png) · [390](fresh-ui/17-plant/maintenance-390.png) | [1280](fresh-ui/17-plant/maintenance-1280.png) |
| /plant/equipment | Register and detail | [360](fresh-ui/17-plant/equipment-360.png) · [390](fresh-ui/17-plant/equipment-390.png) | [1280](fresh-ui/17-plant/equipment-1280.png) |
| /plant/requisitions | Register and detail | [360](fresh-ui/17-plant/requisitions-360.png) · [390](fresh-ui/17-plant/requisitions-390.png) | [1280](fresh-ui/17-plant/requisitions-1280.png) |
| /plant/allocations | Register and detail | [360](fresh-ui/17-plant/allocations-360.png) · [390](fresh-ui/17-plant/allocations-390.png) | [1280](fresh-ui/17-plant/allocations-1280.png) |
| /plant/logs | Register and detail | [360](fresh-ui/17-plant/logs-360.png) · [390](fresh-ui/17-plant/logs-390.png) | [1280](fresh-ui/17-plant/logs-1280.png) |
| /plant/log-verification | Register and detail | [360](fresh-ui/17-plant/log-verification-360.png) · [390](fresh-ui/17-plant/log-verification-390.png) | [1280](fresh-ui/17-plant/log-verification-1280.png) |
| /plant/fuel-issues | Register and detail | [360](fresh-ui/17-plant/fuel-issues-360.png) · [390](fresh-ui/17-plant/fuel-issues-390.png) | [1280](fresh-ui/17-plant/fuel-issues-1280.png) |
| /plant/fuel-tanks | Register and detail | [360](fresh-ui/17-plant/fuel-tanks-360.png) · [390](fresh-ui/17-plant/fuel-tanks-390.png) | [1280](fresh-ui/17-plant/fuel-tanks-1280.png) |
| /plant/fuel-anomalies | Register and detail | [360](fresh-ui/17-plant/fuel-anomalies-360.png) · [390](fresh-ui/17-plant/fuel-anomalies-390.png) | [1280](fresh-ui/17-plant/fuel-anomalies-1280.png) |
| /plant/pm-schedule | Register and detail | [360](fresh-ui/17-plant/pm-schedule-360.png) · [390](fresh-ui/17-plant/pm-schedule-390.png) | [1280](fresh-ui/17-plant/pm-schedule-1280.png) |
| /plant/job-cards | Register and detail | [360](fresh-ui/17-plant/job-cards-360.png) · [390](fresh-ui/17-plant/job-cards-390.png) | [1280](fresh-ui/17-plant/job-cards-1280.png) |
| /plant/hire-agreements | Register and detail | [360](fresh-ui/17-plant/hire-agreements-360.png) · [390](fresh-ui/17-plant/hire-agreements-390.png) | [1280](fresh-ui/17-plant/hire-agreements-1280.png) |
| /plant/resource-plans | Register and detail | [360](fresh-ui/17-plant/resource-plans-360.png) · [390](fresh-ui/17-plant/resource-plans-390.png) | [1280](fresh-ui/17-plant/resource-plans-1280.png) |
| /plant/record | Register and detail | [360](fresh-ui/17-plant/record-360.png) · [390](fresh-ui/17-plant/record-390.png) | [1280](fresh-ui/17-plant/record-1280.png) |
| /plant/equipment/new | Guided form | [360](fresh-ui/17-plant/equipment-new-360.png) · [390](fresh-ui/17-plant/equipment-new-390.png) | [1280](fresh-ui/17-plant/equipment-new-1280.png) |
| /plant/requisitions/new | Guided form | [360](fresh-ui/17-plant/requisitions-new-360.png) · [390](fresh-ui/17-plant/requisitions-new-390.png) | [1280](fresh-ui/17-plant/requisitions-new-1280.png) |
| /plant/allocations/new | Guided form | [360](fresh-ui/17-plant/allocations-new-360.png) · [390](fresh-ui/17-plant/allocations-new-390.png) | [1280](fresh-ui/17-plant/allocations-new-1280.png) |
| /plant/log-entry | Guided form | [360](fresh-ui/17-plant/log-entry-360.png) · [390](fresh-ui/17-plant/log-entry-390.png) | [1280](fresh-ui/17-plant/log-entry-1280.png) |
| /plant/fuel-issue | Guided form | [360](fresh-ui/17-plant/fuel-issue-360.png) · [390](fresh-ui/17-plant/fuel-issue-390.png) | [1280](fresh-ui/17-plant/fuel-issue-1280.png) |
| /plant/fuel-dip | Guided form | [360](fresh-ui/17-plant/fuel-dip-360.png) · [390](fresh-ui/17-plant/fuel-dip-390.png) | [1280](fresh-ui/17-plant/fuel-dip-1280.png) |
| /plant/reports | Report and analysis | [360](fresh-ui/17-plant/reports-360.png) · [390](fresh-ui/17-plant/reports-390.png) | [1280](fresh-ui/17-plant/reports-1280.png) |
| /plant/utilisation | Report and analysis | [360](fresh-ui/17-plant/utilisation-360.png) · [390](fresh-ui/17-plant/utilisation-390.png) | [1280](fresh-ui/17-plant/utilisation-1280.png) |
| /plant/fuel-reports | Report and analysis | [360](fresh-ui/17-plant/fuel-reports-360.png) · [390](fresh-ui/17-plant/fuel-reports-390.png) | [1280](fresh-ui/17-plant/fuel-reports-1280.png) |
| /plant/hire-bill | Report and analysis | [360](fresh-ui/17-plant/hire-bill-360.png) · [390](fresh-ui/17-plant/hire-bill-390.png) | [1280](fresh-ui/17-plant/hire-bill-1280.png) |
| /plant/hire-comparison | Report and analysis | [360](fresh-ui/17-plant/hire-comparison-360.png) · [390](fresh-ui/17-plant/hire-comparison-390.png) | [1280](fresh-ui/17-plant/hire-comparison-1280.png) |
| /plant/fleet-tower | Report and analysis | [360](fresh-ui/17-plant/fleet-tower-360.png) · [390](fresh-ui/17-plant/fleet-tower-390.png) | [1280](fresh-ui/17-plant/fleet-tower-1280.png) |
| /plant/owning-cost | Report and analysis | [360](fresh-ui/17-plant/owning-cost-360.png) · [390](fresh-ui/17-plant/owning-cost-390.png) | [1280](fresh-ui/17-plant/owning-cost-1280.png) |
| /plant/replacement | Report and analysis | [360](fresh-ui/17-plant/replacement-360.png) · [390](fresh-ui/17-plant/replacement-390.png) | [1280](fresh-ui/17-plant/replacement-1280.png) |
| /plant/capacity | Report and analysis | [360](fresh-ui/17-plant/capacity-360.png) · [390](fresh-ui/17-plant/capacity-390.png) | [1280](fresh-ui/17-plant/capacity-1280.png) |
| /plant/shortage-surplus | Report and analysis | [360](fresh-ui/17-plant/shortage-surplus-360.png) · [390](fresh-ui/17-plant/shortage-surplus-390.png) | [1280](fresh-ui/17-plant/shortage-surplus-1280.png) |
| /plant/machine-rates | Report and analysis | [360](fresh-ui/17-plant/rates-360.png) · [390](fresh-ui/17-plant/rates-390.png) | [1280](fresh-ui/17-plant/rates-1280.png) |
| /plant/gantt | Schedule | [360](fresh-ui/17-plant/gantt-360.png) · [390](fresh-ui/17-plant/gantt-390.png) | [1280](fresh-ui/17-plant/gantt-1280.png) |

## Source files

| File | Change |
| --- | --- |
| `audit-reports/086-machine-icons.md` | Records icon choices and evidence. |
| `audit-reports/087-machine-master.md` | Documents the new APIs, assumptions and tests. |
| `audit-reports/088-machinery-check.md` | Lists this module review and its evidence. |
| `audit-reports/089-rmc-demo.md` | Records the six examples, project counts and access checks. |
| `docs/erp/CLS_FULLSTACK_STATUS.md` | Updates the module inventory and review links. |
| `docs/erp/DB_CHANGES.md` | Lists the three migrations and their rollback effects. |
| `docs/erp/FLAGS.md` | Records Machinery gates and register defaults. |
| `docs/erp/NAMES_MAP.md` | Maps the class, fleet, service and batching data and access keys. |
| `docs/erp/PERMISSION_BASELINE.json` | Adds the Batching Plant view roles. |
| `e2e/design.spec.js` | Checks all twelve inline SVGs beside labels. |
| `e2e/numbering.spec.js` | Checks the next code after the seeded excavator. |
| `e2e/plant-home.spec.js` | Checks machine glyphs and home views at the target widths. |
| `e2e/plant-pages.spec.js` | Checks filtered equipment, paper status, preview and both downloads. Saves review views. |
| `migrations/20261221100000_machine_types.down.sql` | Reverses the machine types changes. |
| `migrations/20261221100000_machine_types.up.sql` | Creates the machine types changes. |
| `migrations/20261221101000_plant_master.down.sql` | Reverses the plant master changes. |
| `migrations/20261221101000_plant_master.up.sql` | Creates the plant master changes. |
| `migrations/20261221102000_rmc_register.down.sql` | Reverses the rmc register changes. |
| `migrations/20261221102000_rmc_register.up.sql` | Creates the rmc register changes. |
| `scripts/fullstack_smoke.mjs` | Walks the live Machinery endpoints and checks the eighth signature chain. |
| `scripts/permission-audit.mjs` | Requires the registered batching route in the route audit. |
| `seeds/demo/mdm.js` | Types eight equipment classes in the existing catalogue. |
| `seeds/demo/plant.js` | Seeds the excavator, class links, ended warranty and two service schedules. |
| `seeds/demo/rmc.js` | Seeds project supervisors and 74 operational records. |
| `seeds/demo/two-projects.js` | Registers the batching import in the shared transaction. |
| `src/client/modules/plant/EntryForm.jsx` | Shows the selected equipment icon on operational forms. |
| `src/client/modules/plant/Equipment360.jsx` | Shows selected machine, paper status, uploads and due service. |
| `src/client/modules/plant/Master.jsx` | Provides search, type filtering, guided entry and CSV import. |
| `src/client/modules/plant/Operations.jsx` | Connects the existing pages to Master, plans, job evidence and typed rows. |
| `src/client/modules/plant/Plans.jsx` | Shows remaining service, plan changes and job evidence. |
| `src/client/modules/plant/Register.jsx` | Places machine badges in register and detail rows. |
| `src/client/modules/plant/Reports.jsx` | Adds status filters, summary tiles, paper matrix and standard downloads. |
| `src/client/modules/plant/api.js` | Queues additional paper pages with the first attachment. |
| `src/client/modules/plant/home/PlantHomePage.jsx` | Adds accessible machine illustrations to dashboard and work rows. |
| `src/client/modules/plant/home/homeConfig.js` | Associates home metrics with their icons. |
| `src/client/modules/plant/labels.js` | Adds Telugu labels for the Machinery screens. |
| `src/client/modules/plant/plant.css` | Styles the responsive list, side panel, form, status and report. |
| `src/client/platform/design/MachineBadge.jsx` | Renders decorative line icons beside machine text. |
| `src/client/platform/design/construction-icons.jsx` | Defines twelve construction outlines on a 24-unit grid. |
| `src/client/platform/design/icon-map.js` | Generated by the token build from the construction registry. |
| `src/client/platform/design/machine.css` | Defines the badge sizes using the existing theme. |
| `src/client/platform/design/machineIcon.js` | Resolves canonical types with a fallback for untyped previews. |
| `src/client/platform/files/upload.js` | Queues machine and paper files, with one retry on a stale preview. |
| `src/client/platform/shell/AppShell.jsx` | Opens the selected equipment paper sheet from the camera shortcut. |
| `src/server/app.js` | Installs the pour approval resolver. |
| `src/server/modules/core/flags.js` | Registers ff.rmc.register. |
| `src/server/modules/core/numbering/service.js` | Maps equipment previews to the existing machine sequence. |
| `src/server/modules/mdm/service.js` | Stores the explicit type on eligible imported classes. |
| `src/server/modules/plant/actions.js` | Connects preventive maintenance entries to plan review. |
| `src/server/modules/plant/documents.js` | Handles multi-page evidence, renewal and checklist responses. |
| `src/server/modules/plant/entries.js` | Allocates class numbers and activates machine details on approval. |
| `src/server/modules/plant/equipment.js` | Delivers class, paper, service and job information to Equipment 360. |
| `src/server/modules/plant/fleet.js` | Surfaces the class key on fleet rows. |
| `src/server/modules/plant/index.js` | Registers three additional Machinery tables. |
| `src/server/modules/plant/maintenance.js` | Saves intervals, computes due values and links job files. |
| `src/server/modules/plant/master.js` | Checks the class and fleet number, computes paper status and saves submitted details. |
| `src/server/modules/plant/pages.js` | Includes typed machine references in operational reads. |
| `src/server/modules/plant/planRevisions.js` | Registers baselines and captures replacement history with the revision service. |
| `src/server/modules/plant/provision.js` | Issues the selected prefix for new seed machines. |
| `src/server/modules/plant/reportCatalog.js` | Lists Machine papers among the 17 report definitions. |
| `src/server/modules/plant/reports.js` | Builds the machine status matrix and per-paper export lines. |
| `src/server/modules/plant/routes.js` | Adds project-protected Master, plans, due and job file routes. |
| `src/server/modules/plant/service.js` | Supplies typed fleet data and the plan revision resolver. |
| `src/server/modules/registry.js` | Mounts the batching module. |
| `src/server/modules/rmc/index.js` | Declares three batching tables and the route prefix. |
| `src/server/modules/rmc/provision.js` | Validates and numbers pours, batches and tickets inside a transaction. |
| `src/server/modules/rmc/routes.js` | Exposes the authenticated batching register. |
| `src/server/modules/rmc/service.js` | Enforces project scope and returns totals and workflow state. |
| `src/shared/design/icon-registry.json` | Lists the machine glyph identifiers and drawing origin. |
| `src/shared/machineTypes.js` | Defines the 12 canonical prefixes and their names. |
| `src/shared/plantPages.js` | Renames the two equipment navigation entries. |
| `tests/demo-two-projects.test.js` | Checks the additional records, six examples, permissions and project counts. |
| `tests/foundation-auth.test.js` | Accounts for two additional project supervisors. |
| `tests/foundation-home.test.js` | Checks both new Lakeview pour requests in Needs You. |
| `tests/foundation-numbering.test.js` | Verifies the updated excavator counter. |
| `tests/foundation-start.test.js` | Checks 75 migrations, flag defaults and the audit count. |
| `tests/machineIcon.test.js` | Tests prefix, legacy words and canonical type precedence. |
| `tests/plant-home.test.js` | Updates the expiry total for the ended warranty. |
| `tests/plant-master.test.js` | Covers typed links, two saves, file scope, approvals and plan revisions. |
| `tests/plant-routes.test.js` | Verifies the current fleet and paper evidence in scoped reads. |
| `tests/plantReports.test.js` | Verifies the replacement report handle and output. |
| `tokens.js` | Generates the icon map from the registry. |

## Screenshots

| Capture | View |
| --- | --- |
| [agreements-1280.png](fresh-ui/17-plant/agreements-1280.png) | Agreements at 1280 px |
| [agreements-360.png](fresh-ui/17-plant/agreements-360.png) | Agreements at 360 px |
| [agreements-390.png](fresh-ui/17-plant/agreements-390.png) | Agreements at 390 px |
| [allocations-1280.png](fresh-ui/17-plant/allocations-1280.png) | Allocations at 1280 px |
| [allocations-360.png](fresh-ui/17-plant/allocations-360.png) | Allocations at 360 px |
| [allocations-390.png](fresh-ui/17-plant/allocations-390.png) | Allocations at 390 px |
| [allocations-detail-1280.png](fresh-ui/17-plant/allocations-detail-1280.png) | Allocations Detail at 1280 px |
| [allocations-detail-360.png](fresh-ui/17-plant/allocations-detail-360.png) | Allocations Detail at 360 px |
| [allocations-detail-390.png](fresh-ui/17-plant/allocations-detail-390.png) | Allocations Detail at 390 px |
| [allocations-new-1280.png](fresh-ui/17-plant/allocations-new-1280.png) | Allocations New at 1280 px |
| [allocations-new-360.png](fresh-ui/17-plant/allocations-new-360.png) | Allocations New at 360 px |
| [allocations-new-390.png](fresh-ui/17-plant/allocations-new-390.png) | Allocations New at 390 px |
| [anomaly-1280.png](fresh-ui/17-plant/anomaly-1280.png) | Anomaly at 1280 px |
| [anomaly-360.png](fresh-ui/17-plant/anomaly-360.png) | Anomaly at 360 px |
| [anomaly-390.png](fresh-ui/17-plant/anomaly-390.png) | Anomaly at 390 px |
| [approval-1280.png](fresh-ui/17-plant/approval-1280.png) | Approval at 1280 px |
| [approval-360.png](fresh-ui/17-plant/approval-360.png) | Approval at 360 px |
| [approval-390.png](fresh-ui/17-plant/approval-390.png) | Approval at 390 px |
| [capacity-1280.png](fresh-ui/17-plant/capacity-1280.png) | Capacity at 1280 px |
| [capacity-360.png](fresh-ui/17-plant/capacity-360.png) | Capacity at 360 px |
| [capacity-390.png](fresh-ui/17-plant/capacity-390.png) | Capacity at 390 px |
| [chart-1280.png](fresh-ui/17-plant/chart-1280.png) | Chart at 1280 px |
| [chart-360.png](fresh-ui/17-plant/chart-360.png) | Chart at 360 px |
| [chart-390.png](fresh-ui/17-plant/chart-390.png) | Chart at 390 px |
| [class-preview-1280.png](fresh-ui/17-plant/class-preview-1280.png) | Class Preview at 1280 px |
| [class-preview-360.png](fresh-ui/17-plant/class-preview-360.png) | Class Preview at 360 px |
| [class-preview-390.png](fresh-ui/17-plant/class-preview-390.png) | Class Preview at 390 px |
| [close-1280.png](fresh-ui/17-plant/close-1280.png) | Close at 1280 px |
| [close-360.png](fresh-ui/17-plant/close-360.png) | Close at 360 px |
| [close-390.png](fresh-ui/17-plant/close-390.png) | Close at 390 px |
| [dashboard-1280.png](fresh-ui/17-plant/dashboard-1280.png) | Dashboard at 1280 px |
| [dashboard-360.png](fresh-ui/17-plant/dashboard-360.png) | Dashboard at 360 px |
| [dashboard-390.png](fresh-ui/17-plant/dashboard-390.png) | Dashboard at 390 px |
| [detail-1280.png](fresh-ui/17-plant/detail-1280.png) | Detail at 1280 px |
| [detail-360.png](fresh-ui/17-plant/detail-360.png) | Detail at 360 px |
| [detail-390.png](fresh-ui/17-plant/detail-390.png) | Detail at 390 px |
| [diesel-1280.png](fresh-ui/17-plant/diesel-1280.png) | Diesel at 1280 px |
| [diesel-360.png](fresh-ui/17-plant/diesel-360.png) | Diesel at 360 px |
| [diesel-390.png](fresh-ui/17-plant/diesel-390.png) | Diesel at 390 px |
| [equipment-1280.png](fresh-ui/17-plant/equipment-1280.png) | Equipment at 1280 px |
| [equipment-360.png](fresh-ui/17-plant/equipment-360.png) | Equipment at 360 px |
| [equipment-390.png](fresh-ui/17-plant/equipment-390.png) | Equipment at 390 px |
| [equipment-new-1280.png](fresh-ui/17-plant/equipment-new-1280.png) | Equipment New at 1280 px |
| [equipment-new-360.png](fresh-ui/17-plant/equipment-new-360.png) | Equipment New at 360 px |
| [equipment-new-390.png](fresh-ui/17-plant/equipment-new-390.png) | Equipment New at 390 px |
| [excavator-papers-1280.png](fresh-ui/17-plant/excavator-papers-1280.png) | Excavator Papers at 1280 px |
| [excavator-papers-360.png](fresh-ui/17-plant/excavator-papers-360.png) | Excavator Papers at 360 px |
| [excavator-papers-390.png](fresh-ui/17-plant/excavator-papers-390.png) | Excavator Papers at 390 px |
| [filtered-1280.png](fresh-ui/17-plant/filtered-1280.png) | Filtered at 1280 px |
| [filtered-360.png](fresh-ui/17-plant/filtered-360.png) | Filtered at 360 px |
| [filtered-390.png](fresh-ui/17-plant/filtered-390.png) | Filtered at 390 px |
| [fleet-1280.png](fresh-ui/17-plant/fleet-1280.png) | Fleet at 1280 px |
| [fleet-360.png](fresh-ui/17-plant/fleet-360.png) | Fleet at 360 px |
| [fleet-390.png](fresh-ui/17-plant/fleet-390.png) | Fleet at 390 px |
| [fleet-tower-1280.png](fresh-ui/17-plant/fleet-tower-1280.png) | Fleet Tower at 1280 px |
| [fleet-tower-360.png](fresh-ui/17-plant/fleet-tower-360.png) | Fleet Tower at 360 px |
| [fleet-tower-390.png](fresh-ui/17-plant/fleet-tower-390.png) | Fleet Tower at 390 px |
| [fuel-anomalies-1280.png](fresh-ui/17-plant/fuel-anomalies-1280.png) | Fuel Anomalies at 1280 px |
| [fuel-anomalies-360.png](fresh-ui/17-plant/fuel-anomalies-360.png) | Fuel Anomalies at 360 px |
| [fuel-anomalies-390.png](fresh-ui/17-plant/fuel-anomalies-390.png) | Fuel Anomalies at 390 px |
| [fuel-anomalies-detail-1280.png](fresh-ui/17-plant/fuel-anomalies-detail-1280.png) | Fuel Anomalies Detail at 1280 px |
| [fuel-anomalies-detail-360.png](fresh-ui/17-plant/fuel-anomalies-detail-360.png) | Fuel Anomalies Detail at 360 px |
| [fuel-anomalies-detail-390.png](fresh-ui/17-plant/fuel-anomalies-detail-390.png) | Fuel Anomalies Detail at 390 px |
| [fuel-dip-1280.png](fresh-ui/17-plant/fuel-dip-1280.png) | Fuel Dip at 1280 px |
| [fuel-dip-360.png](fresh-ui/17-plant/fuel-dip-360.png) | Fuel Dip at 360 px |
| [fuel-dip-390.png](fresh-ui/17-plant/fuel-dip-390.png) | Fuel Dip at 390 px |
| [fuel-issue-1280.png](fresh-ui/17-plant/fuel-issue-1280.png) | Fuel Issue at 1280 px |
| [fuel-issue-360.png](fresh-ui/17-plant/fuel-issue-360.png) | Fuel Issue at 360 px |
| [fuel-issue-390.png](fresh-ui/17-plant/fuel-issue-390.png) | Fuel Issue at 390 px |
| [fuel-issues-1280.png](fresh-ui/17-plant/fuel-issues-1280.png) | Fuel Issues at 1280 px |
| [fuel-issues-360.png](fresh-ui/17-plant/fuel-issues-360.png) | Fuel Issues at 360 px |
| [fuel-issues-390.png](fresh-ui/17-plant/fuel-issues-390.png) | Fuel Issues at 390 px |
| [fuel-reports-1280.png](fresh-ui/17-plant/fuel-reports-1280.png) | Fuel Reports at 1280 px |
| [fuel-reports-360.png](fresh-ui/17-plant/fuel-reports-360.png) | Fuel Reports at 360 px |
| [fuel-reports-390.png](fresh-ui/17-plant/fuel-reports-390.png) | Fuel Reports at 390 px |
| [fuel-tanks-1280.png](fresh-ui/17-plant/fuel-tanks-1280.png) | Fuel Tanks at 1280 px |
| [fuel-tanks-360.png](fresh-ui/17-plant/fuel-tanks-360.png) | Fuel Tanks at 360 px |
| [fuel-tanks-390.png](fresh-ui/17-plant/fuel-tanks-390.png) | Fuel Tanks at 390 px |
| [gantt-1280.png](fresh-ui/17-plant/gantt-1280.png) | Gantt at 1280 px |
| [gantt-360.png](fresh-ui/17-plant/gantt-360.png) | Gantt at 360 px |
| [gantt-390.png](fresh-ui/17-plant/gantt-390.png) | Gantt at 390 px |
| [hire-agreements-1280.png](fresh-ui/17-plant/hire-agreements-1280.png) | Hire Agreements at 1280 px |
| [hire-agreements-360.png](fresh-ui/17-plant/hire-agreements-360.png) | Hire Agreements at 360 px |
| [hire-agreements-390.png](fresh-ui/17-plant/hire-agreements-390.png) | Hire Agreements at 390 px |
| [hire-agreements-entry-1280.png](fresh-ui/17-plant/hire-agreements-entry-1280.png) | Hire Agreements Entry at 1280 px |
| [hire-agreements-entry-360.png](fresh-ui/17-plant/hire-agreements-entry-360.png) | Hire Agreements Entry at 360 px |
| [hire-agreements-entry-390.png](fresh-ui/17-plant/hire-agreements-entry-390.png) | Hire Agreements Entry at 390 px |
| [hire-bill-1280.png](fresh-ui/17-plant/hire-bill-1280.png) | Hire Bill at 1280 px |
| [hire-bill-360.png](fresh-ui/17-plant/hire-bill-360.png) | Hire Bill at 360 px |
| [hire-bill-390.png](fresh-ui/17-plant/hire-bill-390.png) | Hire Bill at 390 px |
| [hire-comparison-1280.png](fresh-ui/17-plant/hire-comparison-1280.png) | Hire Comparison at 1280 px |
| [hire-comparison-360.png](fresh-ui/17-plant/hire-comparison-360.png) | Hire Comparison at 360 px |
| [hire-comparison-390.png](fresh-ui/17-plant/hire-comparison-390.png) | Hire Comparison at 390 px |
| [home-1280.png](fresh-ui/17-plant/home-1280.png) | Home at 1280 px |
| [home-360.png](fresh-ui/17-plant/home-360.png) | Home at 360 px |
| [home-390.png](fresh-ui/17-plant/home-390.png) | Home at 390 px |
| [home-768.png](fresh-ui/17-plant/home-768.png) | Home at 768 px |
| [job-cards-1280.png](fresh-ui/17-plant/job-cards-1280.png) | Job Cards at 1280 px |
| [job-cards-360.png](fresh-ui/17-plant/job-cards-360.png) | Job Cards at 360 px |
| [job-cards-390.png](fresh-ui/17-plant/job-cards-390.png) | Job Cards at 390 px |
| [job-cards-entry-1280.png](fresh-ui/17-plant/job-cards-entry-1280.png) | Job Cards Entry at 1280 px |
| [job-cards-entry-360.png](fresh-ui/17-plant/job-cards-entry-360.png) | Job Cards Entry at 360 px |
| [job-cards-entry-390.png](fresh-ui/17-plant/job-cards-entry-390.png) | Job Cards Entry at 390 px |
| [library-1280.png](fresh-ui/17-plant/library-1280.png) | Library at 1280 px |
| [library-360.png](fresh-ui/17-plant/library-360.png) | Library at 360 px |
| [library-390.png](fresh-ui/17-plant/library-390.png) | Library at 390 px |
| [log-entry-1280.png](fresh-ui/17-plant/log-entry-1280.png) | Log Entry at 1280 px |
| [log-entry-360.png](fresh-ui/17-plant/log-entry-360.png) | Log Entry at 360 px |
| [log-entry-390.png](fresh-ui/17-plant/log-entry-390.png) | Log Entry at 390 px |
| [log-verification-1280.png](fresh-ui/17-plant/log-verification-1280.png) | Log Verification at 1280 px |
| [log-verification-360.png](fresh-ui/17-plant/log-verification-360.png) | Log Verification at 360 px |
| [log-verification-390.png](fresh-ui/17-plant/log-verification-390.png) | Log Verification at 390 px |
| [log-verification-detail-1280.png](fresh-ui/17-plant/log-verification-detail-1280.png) | Log Verification Detail at 1280 px |
| [log-verification-detail-360.png](fresh-ui/17-plant/log-verification-detail-360.png) | Log Verification Detail at 360 px |
| [log-verification-detail-390.png](fresh-ui/17-plant/log-verification-detail-390.png) | Log Verification Detail at 390 px |
| [logs-1280.png](fresh-ui/17-plant/logs-1280.png) | Logs at 1280 px |
| [logs-360.png](fresh-ui/17-plant/logs-360.png) | Logs at 360 px |
| [logs-390.png](fresh-ui/17-plant/logs-390.png) | Logs at 390 px |
| [machine-papers-report-1280.png](fresh-ui/17-plant/machine-papers-report-1280.png) | Machine Papers Report at 1280 px |
| [machine-papers-report-360.png](fresh-ui/17-plant/machine-papers-report-360.png) | Machine Papers Report at 360 px |
| [machine-papers-report-390.png](fresh-ui/17-plant/machine-papers-report-390.png) | Machine Papers Report at 390 px |
| [maintenance-1280.png](fresh-ui/17-plant/maintenance-1280.png) | Maintenance at 1280 px |
| [maintenance-360.png](fresh-ui/17-plant/maintenance-360.png) | Maintenance at 360 px |
| [maintenance-390.png](fresh-ui/17-plant/maintenance-390.png) | Maintenance at 390 px |
| [master-excavator-1280.png](fresh-ui/17-plant/master-excavator-1280.png) | Master Excavator at 1280 px |
| [master-excavator-360.png](fresh-ui/17-plant/master-excavator-360.png) | Master Excavator at 360 px |
| [master-excavator-390.png](fresh-ui/17-plant/master-excavator-390.png) | Master Excavator at 390 px |
| [matrix-1280.png](fresh-ui/17-plant/matrix-1280.png) | Matrix at 1280 px |
| [matrix-360.png](fresh-ui/17-plant/matrix-360.png) | Matrix at 360 px |
| [matrix-390.png](fresh-ui/17-plant/matrix-390.png) | Matrix at 390 px |
| [monthly-1280.png](fresh-ui/17-plant/monthly-1280.png) | Monthly at 1280 px |
| [monthly-360.png](fresh-ui/17-plant/monthly-360.png) | Monthly at 360 px |
| [monthly-390.png](fresh-ui/17-plant/monthly-390.png) | Monthly at 390 px |
| [owning-cost-1280.png](fresh-ui/17-plant/owning-cost-1280.png) | Owning Cost at 1280 px |
| [owning-cost-360.png](fresh-ui/17-plant/owning-cost-360.png) | Owning Cost at 360 px |
| [owning-cost-390.png](fresh-ui/17-plant/owning-cost-390.png) | Owning Cost at 390 px |
| [owning-cost-entry-1280.png](fresh-ui/17-plant/owning-cost-entry-1280.png) | Owning Cost Entry at 1280 px |
| [owning-cost-entry-360.png](fresh-ui/17-plant/owning-cost-entry-360.png) | Owning Cost Entry at 360 px |
| [owning-cost-entry-390.png](fresh-ui/17-plant/owning-cost-entry-390.png) | Owning Cost Entry at 390 px |
| [pm-schedule-1280.png](fresh-ui/17-plant/pm-schedule-1280.png) | Pm Schedule at 1280 px |
| [pm-schedule-360.png](fresh-ui/17-plant/pm-schedule-360.png) | Pm Schedule at 360 px |
| [pm-schedule-390.png](fresh-ui/17-plant/pm-schedule-390.png) | Pm Schedule at 390 px |
| [pm-schedule-entry-1280.png](fresh-ui/17-plant/pm-schedule-entry-1280.png) | Pm Schedule Entry at 1280 px |
| [pm-schedule-entry-360.png](fresh-ui/17-plant/pm-schedule-entry-360.png) | Pm Schedule Entry at 360 px |
| [pm-schedule-entry-390.png](fresh-ui/17-plant/pm-schedule-entry-390.png) | Pm Schedule Entry at 390 px |
| [rates-1280.png](fresh-ui/17-plant/rates-1280.png) | Rates at 1280 px |
| [rates-360.png](fresh-ui/17-plant/rates-360.png) | Rates at 360 px |
| [rates-390.png](fresh-ui/17-plant/rates-390.png) | Rates at 390 px |
| [record-1280.png](fresh-ui/17-plant/record-1280.png) | Record at 1280 px |
| [record-360.png](fresh-ui/17-plant/record-360.png) | Record at 360 px |
| [record-390.png](fresh-ui/17-plant/record-390.png) | Record at 390 px |
| [rent-1280.png](fresh-ui/17-plant/rent-1280.png) | Rent at 1280 px |
| [rent-360.png](fresh-ui/17-plant/rent-360.png) | Rent at 360 px |
| [rent-390.png](fresh-ui/17-plant/rent-390.png) | Rent at 390 px |
| [replacement-1280.png](fresh-ui/17-plant/replacement-1280.png) | Replacement at 1280 px |
| [replacement-360.png](fresh-ui/17-plant/replacement-360.png) | Replacement at 360 px |
| [replacement-390.png](fresh-ui/17-plant/replacement-390.png) | Replacement at 390 px |
| [reports-1280.png](fresh-ui/17-plant/reports-1280.png) | Reports at 1280 px |
| [reports-360.png](fresh-ui/17-plant/reports-360.png) | Reports at 360 px |
| [reports-390.png](fresh-ui/17-plant/reports-390.png) | Reports at 390 px |
| [requisitions-1280.png](fresh-ui/17-plant/requisitions-1280.png) | Requisitions at 1280 px |
| [requisitions-360.png](fresh-ui/17-plant/requisitions-360.png) | Requisitions at 360 px |
| [requisitions-390.png](fresh-ui/17-plant/requisitions-390.png) | Requisitions at 390 px |
| [requisitions-new-1280.png](fresh-ui/17-plant/requisitions-new-1280.png) | Requisitions New at 1280 px |
| [requisitions-new-360.png](fresh-ui/17-plant/requisitions-new-360.png) | Requisitions New at 360 px |
| [requisitions-new-390.png](fresh-ui/17-plant/requisitions-new-390.png) | Requisitions New at 390 px |
| [resource-plans-1280.png](fresh-ui/17-plant/resource-plans-1280.png) | Resource Plans at 1280 px |
| [resource-plans-360.png](fresh-ui/17-plant/resource-plans-360.png) | Resource Plans at 360 px |
| [resource-plans-390.png](fresh-ui/17-plant/resource-plans-390.png) | Resource Plans at 390 px |
| [resource-plans-entry-1280.png](fresh-ui/17-plant/resource-plans-entry-1280.png) | Resource Plans Entry at 1280 px |
| [resource-plans-entry-360.png](fresh-ui/17-plant/resource-plans-entry-360.png) | Resource Plans Entry at 360 px |
| [resource-plans-entry-390.png](fresh-ui/17-plant/resource-plans-entry-390.png) | Resource Plans Entry at 390 px |
| [saved-1280.png](fresh-ui/17-plant/saved-1280.png) | Saved at 1280 px |
| [saved-360.png](fresh-ui/17-plant/saved-360.png) | Saved at 360 px |
| [saved-390.png](fresh-ui/17-plant/saved-390.png) | Saved at 390 px |
| [service-1280.png](fresh-ui/17-plant/service-1280.png) | Service at 1280 px |
| [service-360.png](fresh-ui/17-plant/service-360.png) | Service at 360 px |
| [service-390.png](fresh-ui/17-plant/service-390.png) | Service at 390 px |
| [service-plan-1280.png](fresh-ui/17-plant/service-plan-1280.png) | Service Plan at 1280 px |
| [service-plan-360.png](fresh-ui/17-plant/service-plan-360.png) | Service Plan at 360 px |
| [service-plan-390.png](fresh-ui/17-plant/service-plan-390.png) | Service Plan at 390 px |
| [shift-1280.png](fresh-ui/17-plant/shift-1280.png) | Shift at 1280 px |
| [shift-360.png](fresh-ui/17-plant/shift-360.png) | Shift at 360 px |
| [shift-390.png](fresh-ui/17-plant/shift-390.png) | Shift at 390 px |
| [shift-action-1280.png](fresh-ui/17-plant/shift-action-1280.png) | Shift Action at 1280 px |
| [shift-action-360.png](fresh-ui/17-plant/shift-action-360.png) | Shift Action at 360 px |
| [shift-action-390.png](fresh-ui/17-plant/shift-action-390.png) | Shift Action at 390 px |
| [shortage-surplus-1280.png](fresh-ui/17-plant/shortage-surplus-1280.png) | Shortage Surplus at 1280 px |
| [shortage-surplus-360.png](fresh-ui/17-plant/shortage-surplus-360.png) | Shortage Surplus at 360 px |
| [shortage-surplus-390.png](fresh-ui/17-plant/shortage-surplus-390.png) | Shortage Surplus at 390 px |
| [sign-off-1280.png](fresh-ui/17-plant/sign-off-1280.png) | Sign Off at 1280 px |
| [sign-off-360.png](fresh-ui/17-plant/sign-off-360.png) | Sign Off at 360 px |
| [sign-off-390.png](fresh-ui/17-plant/sign-off-390.png) | Sign Off at 390 px |
| [tank-1280.png](fresh-ui/17-plant/tank-1280.png) | Tank at 1280 px |
| [tank-360.png](fresh-ui/17-plant/tank-360.png) | Tank at 360 px |
| [tank-390.png](fresh-ui/17-plant/tank-390.png) | Tank at 390 px |
| [tc2-cost-1280.png](fresh-ui/17-plant/tc2-cost-1280.png) | Tc2 Cost at 1280 px |
| [tc2-cost-360.png](fresh-ui/17-plant/tc2-cost-360.png) | Tc2 Cost at 360 px |
| [tc2-cost-390.png](fresh-ui/17-plant/tc2-cost-390.png) | Tc2 Cost at 390 px |
| [tc2-deployment-1280.png](fresh-ui/17-plant/tc2-deployment-1280.png) | Tc2 Deployment at 1280 px |
| [tc2-deployment-360.png](fresh-ui/17-plant/tc2-deployment-360.png) | Tc2 Deployment at 360 px |
| [tc2-deployment-390.png](fresh-ui/17-plant/tc2-deployment-390.png) | Tc2 Deployment at 390 px |
| [tc2-details-1280.png](fresh-ui/17-plant/tc2-details-1280.png) | Tc2 Details at 1280 px |
| [tc2-details-360.png](fresh-ui/17-plant/tc2-details-360.png) | Tc2 Details at 360 px |
| [tc2-details-390.png](fresh-ui/17-plant/tc2-details-390.png) | Tc2 Details at 390 px |
| [tc2-diesel-1280.png](fresh-ui/17-plant/tc2-diesel-1280.png) | Tc2 Diesel at 1280 px |
| [tc2-diesel-360.png](fresh-ui/17-plant/tc2-diesel-360.png) | Tc2 Diesel at 360 px |
| [tc2-diesel-390.png](fresh-ui/17-plant/tc2-diesel-390.png) | Tc2 Diesel at 390 px |
| [tc2-documents-1280.png](fresh-ui/17-plant/tc2-documents-1280.png) | Tc2 Documents at 1280 px |
| [tc2-documents-360.png](fresh-ui/17-plant/tc2-documents-360.png) | Tc2 Documents at 360 px |
| [tc2-documents-390.png](fresh-ui/17-plant/tc2-documents-390.png) | Tc2 Documents at 390 px |
| [tc2-history-1280.png](fresh-ui/17-plant/tc2-history-1280.png) | Tc2 History at 1280 px |
| [tc2-history-360.png](fresh-ui/17-plant/tc2-history-360.png) | Tc2 History at 360 px |
| [tc2-history-390.png](fresh-ui/17-plant/tc2-history-390.png) | Tc2 History at 390 px |
| [tc2-logs-1280.png](fresh-ui/17-plant/tc2-logs-1280.png) | Tc2 Logs at 1280 px |
| [tc2-logs-360.png](fresh-ui/17-plant/tc2-logs-360.png) | Tc2 Logs at 360 px |
| [tc2-logs-390.png](fresh-ui/17-plant/tc2-logs-390.png) | Tc2 Logs at 390 px |
| [tc2-maintenance-1280.png](fresh-ui/17-plant/tc2-maintenance-1280.png) | Tc2 Maintenance at 1280 px |
| [tc2-maintenance-360.png](fresh-ui/17-plant/tc2-maintenance-360.png) | Tc2 Maintenance at 360 px |
| [tc2-maintenance-390.png](fresh-ui/17-plant/tc2-maintenance-390.png) | Tc2 Maintenance at 390 px |
| [terms-1280.png](fresh-ui/17-plant/terms-1280.png) | Terms at 1280 px |
| [terms-360.png](fresh-ui/17-plant/terms-360.png) | Terms at 360 px |
| [terms-390.png](fresh-ui/17-plant/terms-390.png) | Terms at 390 px |
| [tp08-allocation-1280.png](fresh-ui/17-plant/tp08-allocation-1280.png) | Tp08 Allocation at 1280 px |
| [tp08-allocation-360.png](fresh-ui/17-plant/tp08-allocation-360.png) | Tp08 Allocation at 360 px |
| [tp08-allocation-390.png](fresh-ui/17-plant/tp08-allocation-390.png) | Tp08 Allocation at 390 px |
| [tp08-expiry-1280.png](fresh-ui/17-plant/tp08-expiry-1280.png) | Tp08 Expiry at 1280 px |
| [tp08-expiry-360.png](fresh-ui/17-plant/tp08-expiry-360.png) | Tp08 Expiry at 360 px |
| [tp08-expiry-390.png](fresh-ui/17-plant/tp08-expiry-390.png) | Tp08 Expiry at 390 px |
| [tp08-renew-1280.png](fresh-ui/17-plant/tp08-renew-1280.png) | Tp08 Renew at 1280 px |
| [tp08-renew-360.png](fresh-ui/17-plant/tp08-renew-360.png) | Tp08 Renew at 360 px |
| [tp08-renew-390.png](fresh-ui/17-plant/tp08-renew-390.png) | Tp08 Renew at 390 px |
| [utilisation-1280.png](fresh-ui/17-plant/utilisation-1280.png) | Utilisation at 1280 px |
| [utilisation-360.png](fresh-ui/17-plant/utilisation-360.png) | Utilisation at 360 px |
| [utilisation-390.png](fresh-ui/17-plant/utilisation-390.png) | Utilisation at 390 px |

Visual approval: pending with the owner
