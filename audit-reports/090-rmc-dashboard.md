# 090 · Batching Plant dashboard

## Back end

- `20261221110000_rmc_home.up.sql` updates the existing register, replaces the menu placeholder and installs the dashboard flag.
- `20261221110000_rmc_home.down.sql` restores the placeholder and removes the dashboard defaults, list paths and both new columns. Back up recorded costs before rollback.
- `rmc_batches` now accepts positive material_milli and nonnegative cost_paise. A missing value keeps that project from Final. Amounts use integers, and the close calculation rounds cost per m³ once. The register omits cost.
- `ui_navigation_entries` has one visible Plant home and four hidden list routes. Old /batching links still work.
- `core_feature_flags` adds ff.rmc.p2002 for development, tests and demo, off by default elsewhere. The existing ff.rmc.register must also be on.
- `ui_work_items` reuses six source IDs for work assignments. Reminders are separate audited entries, at most one per record, recipient and day.
- `rmc_pours` uses existing RMC_POUR workflow instances and current tasks for approval state and the next reviewer.
- `rmc_tickets` supplies dispatch, arrival, return and receipt information. The proof service attaches files to rmc_record. A general attachment does not confirm site receipt.
- `rmc.material-cost` registers Batching plant with monthly MIS close. The owner is PLANTMGR, with PM as the demo fallback. Missing production or incomplete batch inputs appear as open lines. No financial posting or new event type is needed.
- `rmc.register.view` is the existing project permission, now including PLANTMGR. This repository has no separate plant, requisition or cost view keys for RMC. File and workflow actions also check their respective grants.

### API under /api/v1

- GET `/rmc/home` returns scoped totals, comparison data, assignments, chip counts, steps, weekly volumes, reporting dates and the standard dashboard sections.
- GET `/rmc/list` applies the same calculation as the selected tile.
- GET `/rmc/record` verifies the record belongs to the selected project before returning its details and allowed actions.
- POST `/rmc/remind` checks the current owner, project and record state before processing a retry-safe reminder.
- GET `/rmc/register` keeps 089's day selection and excludes raw costs.
- GET `/ui/navigation` exposes the new routes only when permitted and enabled.
- GET `/ui/launchpad` shows counts by project for Plant, independently of Machinery.
- GET `/ui/home/needs-you` lists Plant assignments and avoids counting the same pending approval twice.
- Existing record-file and report services check project access for attached proof and the rmc-dashboard PDF and Excel snapshot.

### Server verification

All four tests in `tests/rmc-home.test.js` passed. They compare the dashboard with the source lists, chart, launchpad and row helpers, verify reviewer actions, linked proof access and repeated reminders, test 403, 404 and 422 responses and disabled navigation, and prove that missing inputs block Final and trigger one overdue escalation.

| Demo scope | Concrete (m³) | Requests waiting | Mixers out | Over limit | Work rows |
| --- | ---: | ---: | ---: | ---: | ---: |
| Both projects | 412 | 5 | 7 | 3 | 6 |
| Lakeview Residency | 186 | 2 | 3 | 1 | 3 |
| NH-44 Bridge Package | 226 | 3 | 4 | 2 | 3 |

The demo displays the latest seeded production date, 18 December 2026. Other installations use the current day. Weekly bars use recorded batches only.

## Files changed

- `docs/erp/CLS_FULLSTACK_STATUS.md` — Update implementation totals and dashboard reference.
- `docs/erp/DB_CHANGES.md` — Describe the new migration and rollback.
- `docs/erp/FLAGS.md` — Document flag dependencies and defaults.
- `docs/erp/NAMES_MAP.md` — Record Plant paths, grants and service names.
- `docs/erp/PERMISSION_BASELINE.json` — Include the plant manager in the existing read grant.
- `scripts/permission-audit.mjs` — Require the five RMC endpoints.
- `seeds/demo/rmc.js` — Track the six real demonstration records through the service.
- `src/client/modules/updates/Dashboard.jsx` — Use the configured production date label in the dashboard and export.
- `src/client/platform/design/MachineBadge.jsx` — Add the warning symbol to the shared icon set.
- `src/client/platform/shell/AppShell.jsx` — Mount lazy Plant pages, support old links and resolve breadcrumbs.
- `src/client/platform/workdesk/DetailPanel.jsx` — Allow record-specific actions in the standard panel.
- `src/client/platform/workdesk/ModuleHome.jsx` — Use the dashboard tile icon renderer.
- `src/client/platform/workdesk/RecordFiles.jsx` — Expose the shared dialog for targeted proof.
- `src/client/platform/workdesk/ScanPhotoSheet.jsx` — Accept a fixed record target with no unrelated scanner actions.
- `src/client/platform/workdesk/WorkList.jsx` — Display the Plant work heading.
- `src/server/modules/core/flags.js` — Include the Plant dashboard in demo defaults.
- `src/server/modules/core/reports.js` — Guard Plant snapshot downloads by project and flags.
- `src/server/modules/rmc/index.js` — Register the close check when mounting the module.
- `src/server/modules/rmc/provision.js` — Create idempotent work assignments from verified source rows.
- `src/server/modules/rmc/routes.js` — Serve reads and replay-safe reminder requests.
- `src/server/modules/rmc/service.js` — Scope record proof, resolve sources and keep costs private.
- `src/server/modules/ui/home.js` — Include permitted personal work without duplicate approvals.
- `src/server/modules/ui/navigation.js` — Check the register flag and provide Telugu route labels.
- `src/server/modules/ui/routes.js` — Register Plant launchpad counts.
- `src/server/modules/updates/dashboard.js` — Limit the month close summary to permitted project lines.
- `tests/foundation-home.test.js` — Check the additional personal assignment.
- `tests/foundation-start.test.js` — Check flags, seed audit totals and migration count.
- `e2e/rmc-home.spec.js` — Exercise filters, detail, proof, exports, scope and layout across devices.
- `tests/hr-leave-cover.test.js` — Prove transfer requires access to the new duties and give the leave scenario independent work.
- `tests/mis-close.test.js` — Verify HR and Payroll finalisation by module instead of alphabetical position.
- `e2e/mis-close.spec.js` — Select HR explicitly in the browser fixture before finalising.
- `migrations/20261221110000_rmc_home.down.sql` — Restore the previous navigation and schema.
- `migrations/20261221110000_rmc_home.up.sql` — Install the dashboard flag, menu and batch inputs.
- `src/client/modules/rmc/Actions.jsx` — Show permitted next steps, targeted photos and reminders.
- `src/client/modules/rmc/Register.jsx` — Render filtered lists, a single record and its proof.
- `src/client/modules/rmc/home/RmcHomePage.jsx` — Bind the shared home component and preserve photo confirmation on sync.
- `src/client/modules/rmc/home/homeConfig.js` — Format Indian numbers and map server rows and tiles.
- `src/client/modules/rmc/index.js` — Declare lazy home and register pages.
- `src/client/modules/rmc/labels.js` — Supply Telugu dashboard translations.
- `src/client/modules/rmc/rmc.css` — Keep cards, chips, icons and step labels readable at compact widths.
- `src/server/modules/rmc/close.js` — Validate monthly material and cost and calculate unit cost.
- `src/server/modules/rmc/home.js` — Build scoped aggregates, lists, details, weekly volumes and reminders.
- `src/shared/rmc.js` — Share tile metadata, paths, grants and the six workflow steps.
- `tests/rmc-home.test.js` — Verify server rules and client mappings.

## Checks

- Fresh migration and database verification passed, including all 76 migration checksums, foreign keys and the audit chain. Schema lint checked 182 tables.
- Demo seeding wrote 57,354 rows including audit on the first pass and zero on the second.
- Migration checks passed 59 of 59 tests. Permission audit checked 501 registered method and path pairs, 34 roles and 115 permissions.
- Lint, TypeScript, Vite production build and bundle budget passed.
- The clean Node run passed all 239 tests. During integration, the HR test had assumed it would be the first department listed. It now selects HR by module. Leave cover tests verify that a substitute without access cannot inherit Plant work, then exercise an authorised handover and return.
- The dedicated Playwright spec passed on mobile, tablet and desktop with the original project fixture and fresh seeds. The four list links opened 60 batches, five pending requests, seven active mixers and two over-limit batches in NH-44. Checks cover the legacy link, switching projects, all four chips, the six-step detail, file upload and access, reminders, permission denial, touch targets, horizontal overflow, enlarged text and browser errors.
- The 32 screenshots cover eight views at 360 × 740, 390 × 844, 768 × 1024 and 1280 × 800. PDF and Excel were downloaded through the desktop view. Both include the 412 m³ production total, reporting date, exception reference and sign-off fields. The demo snapshot itself is unsigned.
- The broad Playwright run used temporary configurations outside the repository, with a shared production build and isolated copies of seeded test databases. This kept the real application, server and permissions in the tests. The route group passed 199 of 201 initially. Both failing mobile cases passed on rerun after selecting HR by module in the close fixture and distinguishing the ticket article from its nested photo article. Both specs were rerun on all three browser projects, six passes in total.
- All 111 other browser cases passed, including compact layout and shell visual tests. Across the two groups, all 312 browser cases passed after the corrections.

## Scope and review

The production schedule and its create action do not exist in this revision. Per the brief, the dashboard omits Plan production. The four linked lists are filtered views with individual records. Full scheduling and operational entry are separate work. Budget data awaits the Step 12 ledger. The demo leaves missing cost inputs open instead of inventing costs. The supplied attachment did not include the two reference PNGs. Visual checks use the shared dashboard standard and the written brief.

## Screenshots

### Home

![home at 360 pixels](fresh-ui/18-rmc/home-360.png)

![home at 390 pixels](fresh-ui/18-rmc/home-390.png)

![home at 768 pixels](fresh-ui/18-rmc/home-768.png)

![home at 1280 pixels](fresh-ui/18-rmc/home-1280.png)

### Detail

![detail at 360 pixels](fresh-ui/18-rmc/detail-360.png)

![detail at 390 pixels](fresh-ui/18-rmc/detail-390.png)

![detail at 768 pixels](fresh-ui/18-rmc/detail-768.png)

![detail at 1280 pixels](fresh-ui/18-rmc/detail-1280.png)

### Chart

![chart at 360 pixels](fresh-ui/18-rmc/chart-360.png)

![chart at 390 pixels](fresh-ui/18-rmc/chart-390.png)

![chart at 768 pixels](fresh-ui/18-rmc/chart-768.png)

![chart at 1280 pixels](fresh-ui/18-rmc/chart-1280.png)

### Record

![record at 360 pixels](fresh-ui/18-rmc/record-360.png)

![record at 390 pixels](fresh-ui/18-rmc/record-390.png)

![record at 768 pixels](fresh-ui/18-rmc/record-768.png)

![record at 1280 pixels](fresh-ui/18-rmc/record-1280.png)

### Batches

![batches at 360 pixels](fresh-ui/18-rmc/batches-360.png)

![batches at 390 pixels](fresh-ui/18-rmc/batches-390.png)

![batches at 768 pixels](fresh-ui/18-rmc/batches-768.png)

![batches at 1280 pixels](fresh-ui/18-rmc/batches-1280.png)

### Requisitions

![requisitions at 360 pixels](fresh-ui/18-rmc/requisitions-360.png)

![requisitions at 390 pixels](fresh-ui/18-rmc/requisitions-390.png)

![requisitions at 768 pixels](fresh-ui/18-rmc/requisitions-768.png)

![requisitions at 1280 pixels](fresh-ui/18-rmc/requisitions-1280.png)

### Delivery Tickets

![delivery-tickets at 360 pixels](fresh-ui/18-rmc/delivery-tickets-360.png)

![delivery-tickets at 390 pixels](fresh-ui/18-rmc/delivery-tickets-390.png)

![delivery-tickets at 768 pixels](fresh-ui/18-rmc/delivery-tickets-768.png)

![delivery-tickets at 1280 pixels](fresh-ui/18-rmc/delivery-tickets-1280.png)

### Consumption

![consumption at 360 pixels](fresh-ui/18-rmc/consumption-360.png)

![consumption at 390 pixels](fresh-ui/18-rmc/consumption-390.png)

![consumption at 768 pixels](fresh-ui/18-rmc/consumption-768.png)

![consumption at 1280 pixels](fresh-ui/18-rmc/consumption-1280.png)

Visual approval: approved by the owner
