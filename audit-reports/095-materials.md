# 095 · Batching plant material reconciliation

## Back end

The new report compares the mix design, the weights recorded by the plant and the quantities issued by Stores. The existing Batch Records register remains the source of measured weights. The reconciliation is read-only. It creates no charges, stock adjustments or duplicate accounting events.

### Database

| Object | Change |
| --- | --- |
| `20261221171700_rmc_reconcile.up.sql` | Add plant issues, dated stock readings, scales, optional mix water and the navigation permission. |
| `20261221171700_rmc_reconcile.down.sql` | Restore the old permission and remove only the three additions and the optional column. Preserve live measurements and issues before rollback. |
| `inv_issues` | Posted issue lines with company, project, store, item, date, unit, integer thousandths, nullable plant_id and optional batch_id. Each relation has an index. |
| `rmc_silos` | Plant, material, Item Master link, silo name, stock_milli and measured_on. |
| `rmc_scales` | Plant, material, scale name, calibrated_on and due_on. |
| `rmc_mix_designs` | Nullable water in thousandths of a kilogram per m³. |
| `rmc_batches` | The existing actual_json holds measured water alongside the other weights. The existing volume, approval and material fields retain their units. |
| `ui_navigation_entries` | Changes the consumption page from the general register permission to rmc.consumption.view. |
| `core_parameters` | Reuses the existing project parameter store for rmc.consumption.tolerance_pct. Defaults to 2 when there is no live value. |

### API

These paths share the `/api/v1` prefix. The service checks the enabled features, authenticated identity and project access. The report reads the approved plant and uses its Item Master mappings. Plant, date and grouping filters are validated on the server.

| Method and path | Result |
| --- | --- |
| GET /rmc/consumption | Project and plant filters, from and to, today, week or month to date, by material, batch or day, status, measurements, biggest gap, flagged batches and scale due date. Legacy callers without a grouping or plant filter receive batches. |
| GET /rmc/consumption/:id | Preserves the individual load view and applies the current material tolerance. |
| GET /rmc/plants/:id/silos | Dated stock, plant and material to item links. |
| GET /rmc/plants/:id/scales | Scale names, materials and calibration dates. |
| GET /inv/issues | Returns posted issue lines for an authorized plant and inclusive date range. The report reads the same Stores service. |
| GET /rmc/register | Counts approved or imported loads that exceed the project tolerance on any measured material. |
| GET /rmc/home | Links the Batches over limit tile to the filtered batch view. |
| GET /rmc/batches and /rmc/batches/:id | Show the material target, measured weight and difference in kg. Entry choices include the project tolerance. |
| POST /rmc/batches and PATCH /rmc/batches/:id | Accept a water reading and take the tolerance from the project. Existing approval and charge posting stay in place. |
| GET /rmc/mix-designs and /rmc/mix-designs/:id | Include the optional water rate in the mix and its total. |
| GET /rmc/mix-designs/check | Checks supplied water with the dry weights. |
| POST /rmc/mix-designs and PATCH /rmc/mix-designs/:id | Save the water target with the recipe, including the existing approval controls. |
| GET /rmc/requisitions/:id/plan | Include water when the approved mix specifies it. |
| POST /core/parameters and PATCH /core/parameters | Validate and maintain the project tolerance through the existing administrator workflow. |
| POST /core/report-signoffs | Recompute scoped measurements and compare the digest and printed line count before recording an export. |

The new permission `rmc.consumption.view` covers BPIC, PLANTMGR, PM, PD, DIR, PLAN and PMSUP, matching the old project's register roles. Existing `ff.rmc.register` and `ff.rmc.p2002` switches still control access. Batch entry retains its original write permission and approval chain. The setup screen accepts the named tolerance parameter from 0 through 100 percent with up to three decimal places.

### Calculations and checks

- Each load's expected weight is the approved mix rate multiplied by its volume, rounded to a thousandth of a kilogram. The period percentage uses the sum of the weights. Each percentage is relative to the expected weight. The absolute difference must exceed the tolerance to be over limit. Exactly 2% is in limit at the default setting.
- A zero target has no percentage. A missing reading stays missing. An unmapped water reading shows **meter**. A plant-level issue counts once for the selected material and day. It appears against an individual batch only when Stores supplies that link. A dash indicates no attributed weight.
- Five reconciliation tests cover signed differences and boundaries, the actual weights of all 33 NH-44 loads, day totals, plant and item matching, stock, scales, unauthorized and invalid requests, the project setting, dashboard counts and stale exports. All five passed.
- A separate upgrade check used a copy of the 094 demo database. It verified up, no-op replay, down before use, up again, then two seed runs. All original IDs and numbers for ten pours, 60 batches and seven tickets remained available. Approval records, audit integrity and foreign keys passed. The second seed added zero rows.

| 18 December 2026 · cement | Lakeview Residency | NH-44 Bridge Package |
| --- | ---: | ---: |
| Should use | 65,100 kg | 85,880 kg |
| Plant used | 66,727.5 kg | 88,027 kg |
| Store gave | 67,000 kg | 88,500 kg |
| Plant less mix | +1,627.5 kg | +2,147 kg |
| Store less plant | 272.5 kg | 473 kg |
| Variance | +2.5% · Over limit | +2.5% · Over limit |
| Batches over limit | B-2310 | B-2291, B-2292 |

## Screens

The original consumption register showed individual batch comparisons. The new table has one row per material, with readable status words, Indian digit grouping, plant and period controls and a status filter. At phone width each material keeps the three weights together, with percentage and status visible. The material name opens a detail panel for the two differences. The largest gap names the loads and scale. Silo stock shows the measurement date.

The **By batch** and **By day** lists expand to show all material weights. Day rows lead to the relevant loads. The dashboard shortcut selects **By batch** and **Over limit**. B-2291 appears first for NH-44. Its +3.4% is the individual load variance. The displayed +2.5% is the plant's overall cement variance. The control room and batch forms also show water when recorded. The existing compact shell and five phone actions remain in place.

### Files changed

| File | Change |
| --- | --- |
| `docs/erp/DB_CHANGES.md` | Record the additive schema and rollback. |
| `docs/erp/FLAGS.md` | Document how the current batching flags protect reconciliation. |
| `docs/erp/NAMES_MAP.md` | Document query options, units, setting and Stores integration. |
| `docs/erp/PERMISSION_BASELINE.json` | Register the dedicated consumption view for the existing plant register roles. |
| `e2e/rmc-reconcile.spec.js` | Test the two gaps, filters, downloads, drill-down and dashboard across four widths. |
| `migrations/20261221171700_rmc_reconcile.down.sql` | Restore the previous navigation permission and remove the new objects. |
| `migrations/20261221171700_rmc_reconcile.up.sql` | Add issue lines, plant readings, calibration records and mix water. |
| `scripts/permission-audit.mjs` | Include the Stores issue route in the permission inventory. |
| `seeds/demo/mdm.js` | Allocate bulk items within the existing demo catalogue. |
| `seeds/demo/rmc-materials.js` | Seed measured loads, silo stock, scales, mapped issues and unrelated store lines. |
| `seeds/demo/rmc.js` | Run the guarded materials seed for both plants. |
| `src/client/modules/core/SetupPage.jsx` | Allow the documented dotted tolerance code in the parameter form. |
| `src/client/modules/rmc/Control.jsx` | Show plan water only when the mix has a target. |
| `src/client/modules/rmc/Entry.jsx` | Show the project limit and allow water entry on mixes and loads. |
| `src/client/modules/rmc/Operations.jsx` | Route the consumption list to reconciliation and label the batch weight columns. |
| `src/client/modules/rmc/Reconcile.jsx` | Implement the three views, controls, gap, readings and print kit. |
| `src/client/modules/rmc/labels.js` | Add Telugu filter, status and measurement labels. |
| `src/client/modules/rmc/reconcile.css` | Adapt the table and stock layout for compact and wide screens. |
| `src/client/platform/shell/AppShell.jsx` | Keep plant, grouping and period in navigation history. |
| `src/server/modules/core/admin.js` | Validate live project tolerance values with the shared rule. |
| `src/server/modules/core/reports.js` | Recheck the line count and measurement digest at sign-off. |
| `src/server/modules/inv/index.js` | Expose scoped posted issue lines and validate the transaction-only demo import. |
| `src/server/modules/mdm/service.js` | Update units only on untouched demo item profiles during upgrade. |
| `src/server/modules/registry.js` | Register the Stores read service. |
| `src/server/modules/rmc/home.js` | Explain and link the dashboard exceptions. |
| `src/server/modules/rmc/index.js` | Declare the silo and scale tables in the plant module. |
| `src/server/modules/rmc/operations.js` | Support optional water and use the project tolerance for new batches. |
| `src/server/modules/rmc/reads.js` | Retain detail reads, expose entry limits and connect reconciliation. |
| `src/server/modules/rmc/reconcile.js` | Compute weighted material totals, attributed issues, exceptions and calibration context. |
| `src/server/modules/rmc/routes.js` | Mount silo and scale reads through the scoped route handler. |
| `src/server/modules/rmc/service.js` | Count loads outside the project tolerance across all materials. |
| `src/server/modules/rmc/weights.js` | Share recipe quantities, limits and signed differences across views. |
| `src/shared/rmcPages.js` | Declare water and the consumption permission. |
| `tests/demo-two-projects.test.js` | Assert exact row and audit counts for the two-project fixture. |
| `tests/foundation-start.test.js` | Verify the additional migration and expected seed audit entries. |
| `tests/rmc-reconcile.test.js` | Check calculations, access, stock, project tolerance, exports and stale reports. |

## Verification

| Check | Result |
| --- | --- |
| npm run migrate, npm run erp:db-check | Passed. Verified integrity, foreign keys, 78 migration checksums and the company audit chain. |
| npm run seed:demo twice | 58,577 database writes including audit, then zero. The upgraded 094 copy also replayed with zero writes. |
| npm run erp:migration-check | 59 passed. |
| npm run erp:db-lint | 190 tables checked. |
| npm run erp:permission-audit | 561 registered method and path pairs, 34 roles and 123 permissions. |
| npm run lint, npm run typecheck | Both passed. |
| npm run build, npm run erp:bundle-budget | 2,842 modules transformed. All bundles passed their limits. |
| node --test tests/rmc-*.test.js | 17 passed, including the five reconciliation tests. |
| npx playwright test e2e/rmc-reconcile.spec.js | Three browser projects passed. The mobile project covers both 360 and 390 px. Checks included XL text, 44 px targets, overflow, console errors, filters, drill-down and downloads. |
| Live development API | Plant accounts read both project examples in their respective scopes. Both site-only accounts lacked the menu item and received HTTP 403. |
| Export review | The PDF and Excel samples contain the cement figures, the water meter and the sign-off block. |
| npm run erp:route-check | All 213 route checks passed in 15.8 minutes. |
| npm test | All 252 unit and 327 browser tests passed on the final run. Compact layout and shell visual checks passed on mobile, tablet and desktop. |
| Review package | Verified 28 screenshot dimensions, 33 ZIP entries, all gallery controls, links and embedded images. Checked width at 360 and 1280 px. |
| Source | Commits 29e103c and b4e43e5. The patch matches the implementation and tests relative to 9a16969. |

### Review notes

- Step 16 Stores is still forthcoming. This change establishes the plant issue records and scoped read service used by reconciliation. Demo data includes unrelated withdrawals from the same stores to exercise the plant match. No store posting screen is part of 095.
- The demo assigns five existing generic Item Master entries per project to weighed bulk items and updates untouched sample mixes and loads to demonstrate the discrepancy. The older demo database was preserved separately. The live application uses a dedicated local demo database.
- The example exports are generated through the Plant print kit. They show the real approval state, including unsigned approval positions.
- The supplied brief references `18-rmc-materials-web.png`. That image was unavailable, so the review uses the written specification, shared design tokens and four viewport captures. Exact visual correspondence to the referenced picture remains unverified.

## Screenshots

| Screen | 360 × 740 | 390 × 844 | 768 × 1024 | 1280 desktop |
| --- | --- | --- | --- | --- |
| Material comparison | [360 px](fresh-ui/095/material-360.png) | [390 px](fresh-ui/095/material-390.png) | [768 px](fresh-ui/095/material-768.png) | [1280 px](fresh-ui/095/material-1280.png) |
| Cement difference | [360 px](fresh-ui/095/gap-360.png) | [390 px](fresh-ui/095/gap-390.png) | [768 px](fresh-ui/095/gap-768.png) | [1280 px](fresh-ui/095/gap-1280.png) |
| Silo stock and calibration | [360 px](fresh-ui/095/stock-360.png) | [390 px](fresh-ui/095/stock-390.png) | [768 px](fresh-ui/095/stock-768.png) | [1280 px](fresh-ui/095/stock-1280.png) |
| Batch B-2291 | [360 px](fresh-ui/095/batch-360.png) | [390 px](fresh-ui/095/batch-390.png) | [768 px](fresh-ui/095/batch-768.png) | [1280 px](fresh-ui/095/batch-1280.png) |
| Day totals | [360 px](fresh-ui/095/day-360.png) | [390 px](fresh-ui/095/day-390.png) | [768 px](fresh-ui/095/day-768.png) | [1280 px](fresh-ui/095/day-1280.png) |
| Batch weights | [360 px](fresh-ui/095/weights-360.png) | [390 px](fresh-ui/095/weights-390.png) | [768 px](fresh-ui/095/weights-768.png) | [1280 px](fresh-ui/095/weights-1280.png) |
| Dashboard exceptions | [360 px](fresh-ui/095/over-360.png) | [390 px](fresh-ui/095/over-390.png) | [768 px](fresh-ui/095/over-768.png) | [1280 px](fresh-ui/095/over-1280.png) |

Visual approval: pending with the owner
