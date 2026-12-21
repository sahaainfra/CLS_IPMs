# 083 · Machine rates for analysis

Open **Machine rates** on NH-44. The November EX-4 example has ₹1,20,000 owning, ₹40,000 operator and ₹36,000 repairs over 100 hours. This gives **₹1,960 per hour without diesel** and ₹15,680 for the configured eight-hour day. Adding ₹54,000 diesel gives ₹2,500 per hour. Gopal R has both project Plant and library rights in the demo. Srinu M can see costs and is directed to ask the estimator to send them.

## Server

The shared migration `20261221080000_plant_shifts_rates.up.sql` and its down script add `plant_rate_settings` for working days and hours, `plant_cost_splits` for operating costs and idle time, `plant_hire_terms` for basis, inclusions and GST code, `plant_machine_units` for meter and class, `plant_library_rates` for source identity and `plant_rate_runs` for monthly counts. The existing `mdm_catalog` rate library stores the price in paise and records EQUIPMENT, MACHINERY, source IDs, month, class and basis.

- GET `/api/v1/plant/machine-rates`, `/api/v1/plant/fleet/snapshots` and `/api/v1/plant/fleet/costs` use approved monthly owning-cost documents for past calendar months. The existing individual equipment snapshot endpoint is preserved. The three-month rate divides combined costs by combined measured units. Incomplete splits are flagged. The service never treats an unsplit operating total as known diesel cost.
- GET `/api/v1/plant/hire-agreements?status=APPROVED&direction=IN` supplies approved current hire terms. Hour, day and month conversions use configured working days and hours. The agreed price retains its contractual fuel and operator inclusions. The dated GST master supplies the separate tax percentage. Confirm with a tax adviser.
- POST `/api/v1/plant/machine-rates/send-to-library`, POST `/api/v1/mdm/resource-rates` and PUT `/api/v1/plant/resource-rates/:id` derive prices from approved source documents. The server ignores client prices. Source uniqueness is per machine and month, with request replay and audited changes. The rate is a reference value. No money is paid or posted by publication.
- Existing `plant.fleet.costs` and `ff.plant.p1707` gate the page. Manual sends also require the library flag, `mdm.analyse.view` and the existing library writer permission `mdm.item.create`. No new rate permission or feature flag was added.
- The existing minute scheduler runs on the second day in India when `plant.rates.auto_send` is on. It sends previous-month owned rates, excluding hires, incomplete splits and machines without a class item. The demo enables this option. Settings requests use the existing approval policy. Automated tests simulate the date without altering the system clock.

## Screens

- `MachineRates.jsx` provides closed month choices, a weighted three-month comparison, cost explanations, warning words and multi-select publication. Current hires are separate from closed owned costs.
- `EntryForm.jsx` captures the operating split, active class code, meter and hire terms. `Operations.jsx` links the owning-cost page to rates.
- `src/shared/machineRate.js` supplies the exact client and server formulas. `src/client/platform/rates/machineRate.js` exports the public helper.
- `index.js`, `labels.js` and `plant.css` register the page after owning costs and provide Telugu text and compact controls.

## Assumptions for review

The repository has no separate fleet month lock. A completed calendar month with an approved cost document supplies the snapshot. There is no estimate for unrecorded costs. Kilometre meters stay per km. The idle warning starts when idle hours are at least one quarter of running hours. This is advisory. The sample rates use 26 working days and eight hours per day. Auto-send uses hourly rates without diesel, or per km for a distance meter.

## Verification

A fresh database accepted all 70 migrations. Integrity and foreign keys passed, 173 tables passed database lint, and the permission audit covered 487 registered method and path pairs. Repeating the demo seed added zero rows. All 59 foundation checks passed. Lint, type checking, production build and bundle checks passed.

All 211 server and unit tests and 297 browser tests passed. The browser suite ran in two groups with extended timeouts, covering 111 general tests and 186 route checks. The nine machinery browser scenarios also passed in a separate run and are already counted in the route checks.

The referenced Step 07 design pictures were absent from the supplied attachments and workspace. The screens follow the written brief and existing workdesk design. Browser checks cover 360, 390, 768 and 1280 px, including XL text and 44 px targets. These are browser simulations, with camera fixtures in place of physical devices.

## Screenshots

- [Hire Agreements Entry 1280](fresh-ui/083/hire-agreements-entry-1280.png)
- [Hire Agreements Entry 360](fresh-ui/083/hire-agreements-entry-360.png)
- [Hire Agreements Entry 390](fresh-ui/083/hire-agreements-entry-390.png)
- [Hire Agreements Entry 768](fresh-ui/083/hire-agreements-entry-768.png)
- [Library 1280](fresh-ui/083/library-1280.png)
- [Library 360](fresh-ui/083/library-360.png)
- [Library 390](fresh-ui/083/library-390.png)
- [Library 768](fresh-ui/083/library-768.png)
- [Owning Cost Entry 1280](fresh-ui/083/owning-cost-entry-1280.png)
- [Owning Cost Entry 360](fresh-ui/083/owning-cost-entry-360.png)
- [Owning Cost Entry 390](fresh-ui/083/owning-cost-entry-390.png)
- [Owning Cost Entry 768](fresh-ui/083/owning-cost-entry-768.png)
- [Rates 1280](fresh-ui/083/rates-1280.png)
- [Rates 360](fresh-ui/083/rates-360.png)
- [Rates 390](fresh-ui/083/rates-390.png)
- [Rates 768](fresh-ui/083/rates-768.png)

Visual approval: pending with the owner
