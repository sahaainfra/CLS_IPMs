# 085 · Machinery reports

Open **Machinery → Machinery reports**. Choose a project, this month, last month or the calendar year, and all, owned or hired equipment. The site count and due-document count use the current machinery snapshot. Certified hours, diesel issued and the hours-by-type chart use the selected period.

For the December 2026 NH-44 demo there are **17 machines**, **18 running hours**, **85.2 L issued** and **3 papers due**. The piling rig accounts for 12 hours and the excavator for 6 hours. The pending shifts are excluded.

## Available reports

| Group | Reports |
| --- | --- |
| Machines | Equipment register, machine papers, machines by project and status |
| Shifts and hours | Daily certified log, monthly hours by machine, use and idle hours, operator attendance |
| Diesel | Issue register, tank book against dip, running and idle against limit, store issue against PMV receipt |
| Cost and hire | Owning and operating cost, machine rates, hire bills and rent drafts, hire cost against own cost |
| Maintenance | Breakdowns and job cards, service due |

## Server and controls

- GET `/api/v1/plant/reports` returns the permitted catalogue and metrics. GET `/api/v1/plant/reports/:key` joins authorised project records and supplies columns, rows, totals, the source digest and any single approved document reference. Money and quantities are added in their stored units before conversion for display.
- The page uses ff.plant.p1701 and the repository's existing equipment permission plant.register.view. Each group also checks its own gate. Diesel requires plant.fuel.report and cost and hire reports require plant.fleet.costs. Restricted groups are omitted and direct calls are denied.
- Migration `20261221091000_plant_reports` registers the navigation item and plant chain in core_signoff_chains. It has a paired down script. The shared print kit knows PMSUP, PLANTMGR and DIR. The eighth chain is visible in Print Settings.
- The server rechecks the source, filters, row count and matching document before recording an export. A single approved document uses workflow protocol sign-off history. Registers use blank names and signature lines for Plant & Machinery Supervisor, Plant & Equipment Manager and Director. The authenticated downloader remains in the ledger.
- Excel and PDF use the standard company header, paper settings, page numbering and three sign-off boxes. Each accepted export creates one core_report_signoffs record. The administrator's download log reads that same record. A repeated request key does not duplicate it.

## Interpretation

The equipment list covers machines on site. A missing paper means no current paper is on file for that machine. Ending and expired papers use their recorded expiry dates. There is no new statutory paper checklist. Service due uses approved maintenance dates. Tank balances show the whole tank for tanks serving the selected machines. A missing closing dip leaves the variance blank. The Stores side remains blank until Step 16 supplies certified lines. Owned rates use approved closed costs and hires show dated rates overlapping the period. Hire comparisons include approved bills only.

## Export checks

All 17 reports were checked against the server demo data. All 34 sample files were generated on a separate demo database and checked for the CLS Infra header and three sign-off labels. The example pack covers NH-44 from 1 November to 21 December 2026, extended to 31 December for upcoming service. The browser test downloads December Monthly hours by machine and checks the workbook and the final PDF page.

## Verification

A fresh demo database accepted 72 migrations. The second demo seed wrote zero rows. Database integrity, foreign keys and the audit chain passed. Database lint covered 176 tables. The permission audit covered 490 registered method and path pairs, 34 roles and 114 permissions. All 59 foundation checks passed.

All 232 server and unit tests and all 303 browser tests passed, including reruns. The browser groups covered 111 general cases and 192 route cases, including all 15 Machinery scenarios. Two server connection resets cleared on isolated reruns. One mobile fleet check and four HR checks passed after timing out under load. Three Print Settings cases passed after updating the expected list to include Machinery reports. Lint, type checking, the production build and bundle checks passed.

The Step 07 reference pictures were unavailable. The screens follow the written requirements and the existing compact workdesk layout. Chromium checks use 360, 390, 768 and 1280 px with standard and XL text, including 44 px touch targets and horizontal overflow checks. These checks use simulated viewports.

## Screenshots

- [Filtered 1280](fresh-ui/085/filtered-1280.png)
- [Filtered 360](fresh-ui/085/filtered-360.png)
- [Filtered 390](fresh-ui/085/filtered-390.png)
- [Filtered 768](fresh-ui/085/filtered-768.png)
- [Monthly 1280](fresh-ui/085/monthly-1280.png)
- [Monthly 360](fresh-ui/085/monthly-360.png)
- [Monthly 390](fresh-ui/085/monthly-390.png)
- [Monthly 768](fresh-ui/085/monthly-768.png)
- [Reports 1280](fresh-ui/085/reports-1280.png)
- [Reports 360](fresh-ui/085/reports-360.png)
- [Reports 390](fresh-ui/085/reports-390.png)
- [Reports 768](fresh-ui/085/reports-768.png)

Visual approval: pending with the owner
