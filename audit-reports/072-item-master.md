# 072 · Item Master verification

## Server

Item Master passed the five requested server checks using existing services. This step adds no migration, table, column, route, permission, flag or event. The module uses the existing approval, numbering, file, revision, dashboard and report services. All paths below are relative to `/api/v1`. Migration IDs refer to the matching up and down scripts in `migrations/`.

| Server change | Migration | Route | Test | Result |
|---|---|---|---|---|
| Next item code | 20261218190000_core_numbering and 20261221020000_mdm_catalog | GET /mdm/items/next-code?categoryId=… | tests/mdm-routes.test.js and mdmWalk | Passed. Preview reserves nothing. Approval allocates one number after return and resubmission. |
| Register sign-off | 20261219080000_core_reports | POST /core/report-signoffs and GET /core/report-downloads | tests/mdm-reports.test.js and mdmWalk | Passed. A repeat request leaves one download entry. |
| QR label dimensions | 20261221030000_mdm_tax_reports | GET and PUT /mdm/label-settings and GET /mdm/items/:id/label.pdf | tests/mdm-reports.test.js and mdmWalk | Passed. Validated the 50 × 25 mm default, size changes, access and PDF output. |
| Prefix rules and history | 20261221020000_mdm_catalog and 20261221030000_mdm_tax_reports | GET /mdm/item-categories?withCounts=true, GET /mdm/item-categories/:id/history and PUT /mdm/pages/categories | tests/mdm-reports.test.js and mdmWalk | Passed. Recent codes agree. Changing an issued CEM prefix returns 409. |
| Dated GST and state split | 20261220051900_mdm_pages and 20261221030000_mdm_tax_reports | GET /mdm/tax/gst?hsn=…&date=… and GET /mdm/items/:id/gst?date=…&supplierState=… | tests/mdm-reports.test.js and mdmWalk | Passed. The demo HSN 2523 switches from GST28 to GST18 on 22 Sep 2025. The same taxable value yields ₹37.80 each in CGST and SGST or ₹75.60 IGST. |

The tax values are demonstration records. Confirm with a tax adviser before use.

`scripts/fullstack_smoke.mjs` now reads binary PDF responses and runs the Item Master sequence against Express and SQLite. It checks all four dashboard links against their filtered totals, uploads a site photo via the file service, exercises a return with a remark and approval in cycle 2, and compares a superseded unit revision with its replacement. It checks the register and sign-off ledger after approval. A user without access receives HTTP 403. The audit chain passed verification.

## Screens

| File | Change |
|---|---|
| src/client/modules/mdm/Pending.jsx | Shares the loading skeleton, workdesk error state and retry action within Item Master. |
| src/client/modules/mdm/MasterPage.jsx | Uses the shared loading and retry component. |
| src/client/modules/mdm/Categories.jsx | Handles pending data, failed loads, empty counts and category history. |
| src/client/modules/mdm/Reports.jsx | Uses consistent loading and retry controls for report data. |
| src/client/modules/mdm/Tax.jsx | Handles pending, missing and failed tax lookups with readable counts and retry. |
| src/client/modules/mdm/ItemForm.jsx | Offers retry when the dated tax lookup fails. |
| src/client/platform/tax/gst.js | Allows the form to repeat the current request. |
| e2e/mdm-review.js | Checks clipping, horizontal overflow and touch targets at normal and XL text and records screenshots with MDM_REVIEW=1. |
| e2e/mdm-home.spec.js | Captures the dashboard after data loads. |
| e2e/mdm-pages.spec.js | Captures registers, records and creation forms. |
| e2e/mdm-reports.spec.js | Captures the report directory. |

### Page patterns

| Pattern | Pages | Shared components and controls |
|---|---|---|
| Module dashboard | Home | Scoped home, work queue and linked totals |
| Register | Change requests, duplicates, units, GST rates, HSN/SAC, items, categories, migration, rates, partners, approvals and states | Work rows, worded statuses, filters and record actions. Category and tax settings stay with their respective registers. |
| Record | Item and partner | Record panels, approval steps and revision history where applicable |
| Form | New item and partner registration | Labelled fields, step controls and phone actions |
| Report directory | Reports | Report filters and shared print controls |

All 18 views fit a dashboard, list, record, form or report pattern. There are two implementation differences from the generic lists. The 12 registers compose the kit’s WorkRow and status controls in a server-paged list with a local detail panel. The generic WorkList and DetailPanel assume personal work filters and workflow actions. The report directory groups print actions by section and uses the shared print kit. The registers use a split view from 1024 px and open the selected record on smaller screens. No changes to shared workdesk components, branding, compact spacing or navigation were required. The captures include the requested 15 pages, Home, states and reports.

## Verification

- On the clean 072 database, migration applied 65 scripts. Demo seeding wrote 53,045 rows including audit records and zero on replay. Database lint checked 152 tables. The repository provides `erp:db-check` for schema, checksum, integrity, foreign key and audit verification. It has no `erp:schema-diff` command.
- All 59 foundation checks and 11 Item Master server tests passed. The permission audit counted 453 method and path pairs, 32 roles and 108 permissions. The flags `ff.mdm.register`, `ff.mdm.p0602`, `ff.mdm.p0603` and `ff.mdm.p16608` are enabled for development, test and the demo company.
- Lint, type checking, the production build and bundle limits passed.
- All 15 Playwright cases across the three Item Master specs passed using the real server. Phone checks cover 360 and 390 px, tablet 768 px and desktop 1280 px. Normal and XL text passed overflow, clipping and 44 px target checks. No browser console errors were reported. Statuses include text and counts use Indian grouping.
- The combined 072–073 regression suite passed all 472 tests. The npm test run covered 187 unit and server tests plus 111 browser cases with route titles excluded. The separate erp:route-check run covered all 174 route cases. Playwright used the repository device profiles with a 150-second test timeout and 15-second assertion timeout.

### Visual comparison limit

The supplied files and repository did not include `26-mdm-phone.png` or `26-mdm-web.png`. I compared the new Home captures against the saved 064 Home screenshots. At 360, 390 and 768 px they match pixel for pixel. At 1280 px the difference is confined to the sidebar, where Masters now has 14 links, up from seven. I kept those links so the added pages remain accessible. A direct comparison against the two original design images remains open.

## Screenshots

| View | Small phone | Phone | Tablet | Desktop |
|---|---|---|---|---|
| Home | [360 px](fresh-ui/26-mdm/home-360.png) | [390 px](fresh-ui/26-mdm/home-390.png) | [768 px](fresh-ui/26-mdm/home-768.png) | [1280 px](fresh-ui/26-mdm/home-1280.png) |
| Change requests | [360 px](fresh-ui/26-mdm/change-requests-360.png) | [390 px](fresh-ui/26-mdm/change-requests-390.png) | [768 px](fresh-ui/26-mdm/change-requests-768.png) | [1280 px](fresh-ui/26-mdm/change-requests-1280.png) |
| Duplicates | [360 px](fresh-ui/26-mdm/duplicates-360.png) | [390 px](fresh-ui/26-mdm/duplicates-390.png) | [768 px](fresh-ui/26-mdm/duplicates-768.png) | [1280 px](fresh-ui/26-mdm/duplicates-1280.png) |
| Units of measure | [360 px](fresh-ui/26-mdm/uom-360.png) | [390 px](fresh-ui/26-mdm/uom-390.png) | [768 px](fresh-ui/26-mdm/uom-768.png) | [1280 px](fresh-ui/26-mdm/uom-1280.png) |
| GST rates | [360 px](fresh-ui/26-mdm/gst-rates-360.png) | [390 px](fresh-ui/26-mdm/gst-rates-390.png) | [768 px](fresh-ui/26-mdm/gst-rates-768.png) | [1280 px](fresh-ui/26-mdm/gst-rates-1280.png) |
| HSN/SAC | [360 px](fresh-ui/26-mdm/hsn-sac-360.png) | [390 px](fresh-ui/26-mdm/hsn-sac-390.png) | [768 px](fresh-ui/26-mdm/hsn-sac-768.png) | [1280 px](fresh-ui/26-mdm/hsn-sac-1280.png) |
| Items | [360 px](fresh-ui/26-mdm/items-360.png) | [390 px](fresh-ui/26-mdm/items-390.png) | [768 px](fresh-ui/26-mdm/items-768.png) | [1280 px](fresh-ui/26-mdm/items-1280.png) |
| Categories | [360 px](fresh-ui/26-mdm/categories-360.png) | [390 px](fresh-ui/26-mdm/categories-390.png) | [768 px](fresh-ui/26-mdm/categories-768.png) | [1280 px](fresh-ui/26-mdm/categories-1280.png) |
| Migration | [360 px](fresh-ui/26-mdm/migration-360.png) | [390 px](fresh-ui/26-mdm/migration-390.png) | [768 px](fresh-ui/26-mdm/migration-768.png) | [1280 px](fresh-ui/26-mdm/migration-1280.png) |
| Rates | [360 px](fresh-ui/26-mdm/rates-360.png) | [390 px](fresh-ui/26-mdm/rates-390.png) | [768 px](fresh-ui/26-mdm/rates-768.png) | [1280 px](fresh-ui/26-mdm/rates-1280.png) |
| Partners | [360 px](fresh-ui/26-mdm/partners-360.png) | [390 px](fresh-ui/26-mdm/partners-390.png) | [768 px](fresh-ui/26-mdm/partners-768.png) | [1280 px](fresh-ui/26-mdm/partners-1280.png) |
| Approvals | [360 px](fresh-ui/26-mdm/approvals-360.png) | [390 px](fresh-ui/26-mdm/approvals-390.png) | [768 px](fresh-ui/26-mdm/approvals-768.png) | [1280 px](fresh-ui/26-mdm/approvals-1280.png) |
| Item | [360 px](fresh-ui/26-mdm/item-360.png) | [390 px](fresh-ui/26-mdm/item-390.png) | [768 px](fresh-ui/26-mdm/item-768.png) | [1280 px](fresh-ui/26-mdm/item-1280.png) |
| New item | [360 px](fresh-ui/26-mdm/new-item-360.png) | [390 px](fresh-ui/26-mdm/new-item-390.png) | [768 px](fresh-ui/26-mdm/new-item-768.png) | [1280 px](fresh-ui/26-mdm/new-item-1280.png) |
| Partner | [360 px](fresh-ui/26-mdm/partner-360.png) | [390 px](fresh-ui/26-mdm/partner-390.png) | [768 px](fresh-ui/26-mdm/partner-768.png) | [1280 px](fresh-ui/26-mdm/partner-1280.png) |
| Partner registration | [360 px](fresh-ui/26-mdm/registration-360.png) | [390 px](fresh-ui/26-mdm/registration-390.png) | [768 px](fresh-ui/26-mdm/registration-768.png) | [1280 px](fresh-ui/26-mdm/registration-1280.png) |
| States | [360 px](fresh-ui/26-mdm/states-360.png) | [390 px](fresh-ui/26-mdm/states-390.png) | [768 px](fresh-ui/26-mdm/states-768.png) | [1280 px](fresh-ui/26-mdm/states-1280.png) |
| Reports | [360 px](fresh-ui/26-mdm/reports-360.png) | [390 px](fresh-ui/26-mdm/reports-390.png) | [768 px](fresh-ui/26-mdm/reports-768.png) | [1280 px](fresh-ui/26-mdm/reports-1280.png) |

Visual approval: pending with the owner
