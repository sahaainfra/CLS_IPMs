# 087 · Machine Master, papers and service

## Database

- `20261221101000_plant_master` adds the following fields and tables and updates two navigation labels. There are matching down scripts.
- `plant_machines` stores fleet_no, unique within company and project, plus road_vehicle and lifting. Existing fleet numbers come from site_tag. The issued asset code stays immutable.
- `plant_profiles` adds chassis, engine, registration and capacity.
- `plant_master_details` keeps the class, details and paper metadata with the submitted entry pending final approval.
- `plant_paper_rules` relates each of the 12 machine types to the paper checklist and renewal lead time. Road, lifting, hire and year determine applicability. The warranty rule treats this year and the previous model year as new.
- `plant_pm_plans` links service intervals, readings or dates, warnings, scope and checklists to numbered actions.
- Existing paper types include PURCHASE_INVOICE, WARRANTY and HIRE_AGREEMENT. Existing file links, numbering, workflow history, revision records and report signatures are reused.

## API under /api/v1

| Method and route | Result |
| --- | --- |
| GET core/numbering/preview?series=equipment:EXC | Aliases machine:EXC. The first preview does not reserve a number. |
| GET plant/equipment | Project fleet, active classes, paper rules, statuses and service remaining. |
| POST plant/equipment | Checks the class and fleet number, allocates the class code and submits the entry in one transaction. |
| GET plant/equipment/:id | Equipment 360, including the approved file and service details. |
| GET plant/equipment/:id/documents | Machine checklist and evidence. |
| POST plant/equipment/:id/documents | Adds or renews a paper with one or more file references. |
| GET plant/pm/plans | Effective machine and class plans. |
| POST plant/pm/plans | Creates a baseline or submits a new revision. |
| GET plant/pm/due | Hours, kilometres or days remaining and overdue state. |
| POST plant/job-cards/:id/files | Links uploaded proof to a job card under file and project checks. |
| GET plant/reports | Lists reports available to the signed-in user. |
| GET plant/reports/machine-papers | Paper rows, file names, status, filters and machine totals. |

## Checks and review

The server tests cover two simultaneous saves, repeated requests, stale previews, cross-project denial, scoped attachments, job files, approval, a class plan, a date interval and a plan revision. A fresh EX-4 is EXC-00004. The preview is EXC-00005. Two successful saves get EXC-00005 and EXC-00006. The starting service reading is 2,098 hours. Adding 250 hours and subtracting 2,286 leaves 62 hours. Changing the approved interval to 300 leaves 112.

The demo upgrade preserved all 38 original asset codes. Older databases keep their original EX-4 code. The client retries one stale preview. CSV import uses the same protected create operation per row. The queue stores machine drafts and attachments for retry.

The phone opens Equipment 360 and the desktop shows the right-hand panel. The paper export includes the expired EX-4 warranty, number, 15 December 2026 expiry and file name. The standard Machinery chain names the Plant & Machinery Supervisor, Plant & Equipment Manager and Director.

| View | Phone | Desktop |
| --- | --- | --- |
| Master Excavator | [360 px](fresh-ui/17-plant/master-excavator-360.png) | [1280 px](fresh-ui/17-plant/master-excavator-1280.png) |
| Excavator Papers | [360 px](fresh-ui/17-plant/excavator-papers-360.png) | [1280 px](fresh-ui/17-plant/excavator-papers-1280.png) |
| Class Preview | [360 px](fresh-ui/17-plant/class-preview-360.png) | [1280 px](fresh-ui/17-plant/class-preview-1280.png) |
| Service Plan | [360 px](fresh-ui/17-plant/service-plan-360.png) | [1280 px](fresh-ui/17-plant/service-plan-1280.png) |
| Machine Papers Report | [360 px](fresh-ui/17-plant/machine-papers-report-360.png) | [1280 px](fresh-ui/17-plant/machine-papers-report-1280.png) |

- A fresh database applied 75 migrations. Two demo seeds wrote 57,333 and then zero changes including audit entries. Database integrity, foreign keys, migration checksums and the company audit chain passed. Database lint checked 182 tables. This repository has no erp:schema-diff command.
- Permission audit verified 497 registered method and path pairs, 34 roles and 115 permissions. Migration checks passed 59 of 59. The full API smoke walk passed.
- Token generation, lint, type checking, production build and bundle budget passed. The clean npm test rerun passed all 235 unit and integration tests. The project manager's Needs You expectation now counts two pending Lakeview pours.
- Playwright used isolated copies of the real seeded databases and a built client for the personal fixtures. The route checks also used the normal Vite servers. All 24 focused Machinery and icon checks passed, covering 360, 390, 768 and 1280 px, enlarged text, document width, touch targets and browser errors.
- The wider Playwright run covered 309 cases in two groups. Of 111 non-route tests, 109 passed initially. Two mobile shell tests started before the separate demo shell page had been built. Both passed after building it and on the final npm test rerun. Of 198 route tests, 197 passed initially. The tablet photo remained queued beyond the 15-second assertion. That test passed twice unchanged, with the same server and a fresh database. The cause of the delay remains unconfirmed.
- All seven phone groups passed again with screenshot capture enabled. The review includes 78 views at each of 360, 390 and 1280 px and one tablet Home capture.

Visual approval: pending with the owner
