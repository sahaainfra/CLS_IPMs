# 082 · Diesel limits, tank book and receipt matching

On NH-44 Bridge Package the excavator EX-4 has 85.2 litres for six certified running hours. It shows **14.2 L/h against a limit of 12**. The opening dip of 2,100 L and issues of 85.2 L give a book closing of 2,014.8 L. The dip of 2,012.8 L is 2 L below book, or −0.10%.

## Server

The shared migration `20261221080000_plant_shifts_rates.up.sql` and its down script add the machine meter, idle norm and class link in `plant_machine_units`, slips, lines and nullable store certification in `plant_fuel_receipts`, tank inflows in `plant_tank_receipts` and dated explanations and confirmation in `plant_fuel_reviews`. Dip evidence uses `plant_meter_photos`. Existing `ff.plant.p1704`, `plant.fuel.report`, `plant.log.create` and file permissions apply. No new financial posting is created by comparing measurements.

| API under /api/v1/plant/fuel | Result |
| --- | --- |
| GET consumption | Certified hours, litres, running and idle rates, limits and over-limit status per machine. The equipmentId variant retains Equipment 360. |
| GET over-limit | The dashboard and report share the same seven-day calculation. One machine counts once. |
| GET reconciliation | Opening, received, issued, book closing, dip, litre difference and percentage of book closing. A missing closing dip or zero denominator leaves the unavailable measure empty. |
| POST dips/:id/file | METER evidence from the maker of an editable dip. |
| GET matching | Slip and line, both quantities and certifications, machine less store litres. |
| POST anomalies | The equipment maker explains a reading. A different authorised reviewer confirms it. |

The report uses certified log litres first and approved issues as a fallback to avoid double counting. Imported measurements without a timed log are labelled as recorded readings. The first dip establishes the opening balance when no earlier balance exists. Dates are inclusive. In the absence of a separate idle norm the machine norm applies.

## Screens

- `EntryForm.jsx` captures the fuel slip and line and uses Scan · Photo for dips. `api.js` and the shared uploader replay queued evidence.
- `MeterPanels.jsx` displays measurements, anomaly review, store matching and tank reconciliation. `Operations.jsx` keeps existing lists and passes dates to the Excel and PDF report.
- `plant.css` and `labels.js` provide compact layouts, status words and Telugu labels.

## Integration boundary

The Stores module is due in Step 16. An unlinked receipt displays “Stores comes in Step 16”. The server leaves store values empty. The linked branch is exercised in a rolled-back integration test using the internal Stores posting interface. No live Stores posting or fake store certification is included in the demo.

## Verification

A fresh database accepted all 70 migrations. Integrity and foreign keys passed, 173 tables passed database lint, and the permission audit covered 487 registered method and path pairs. Repeating the demo seed added zero rows. All 59 foundation checks passed. Lint, type checking, production build and bundle checks passed.

All 211 server and unit tests and 297 browser tests passed. The browser suite ran in two groups with extended timeouts, covering 111 general tests and 186 route checks. The nine machinery browser scenarios also passed in a separate run and are already counted in the route checks.

The referenced Step 07 design pictures were absent from the supplied attachments and workspace. The screens follow the written brief and existing workdesk design. Browser checks cover 360, 390, 768 and 1280 px, including XL text and 44 px targets. These are browser simulations, with camera fixtures in place of physical devices.

## Screenshots

- [Anomaly 1280](fresh-ui/082/anomaly-1280.png)
- [Anomaly 360](fresh-ui/082/anomaly-360.png)
- [Anomaly 390](fresh-ui/082/anomaly-390.png)
- [Anomaly 768](fresh-ui/082/anomaly-768.png)
- [Diesel 1280](fresh-ui/082/diesel-1280.png)
- [Diesel 360](fresh-ui/082/diesel-360.png)
- [Diesel 390](fresh-ui/082/diesel-390.png)
- [Diesel 768](fresh-ui/082/diesel-768.png)
- [Fuel Dip 1280](fresh-ui/082/fuel-dip-1280.png)
- [Fuel Dip 360](fresh-ui/082/fuel-dip-360.png)
- [Fuel Dip 390](fresh-ui/082/fuel-dip-390.png)
- [Fuel Dip 768](fresh-ui/082/fuel-dip-768.png)
- [Fuel Issue 1280](fresh-ui/082/fuel-issue-1280.png)
- [Fuel Issue 360](fresh-ui/082/fuel-issue-360.png)
- [Fuel Issue 390](fresh-ui/082/fuel-issue-390.png)
- [Fuel Issue 768](fresh-ui/082/fuel-issue-768.png)
- [Tank 1280](fresh-ui/082/tank-1280.png)
- [Tank 360](fresh-ui/082/tank-360.png)
- [Tank 390](fresh-ui/082/tank-390.png)
- [Tank 768](fresh-ui/082/tank-768.png)

Visual approval: pending with the owner
