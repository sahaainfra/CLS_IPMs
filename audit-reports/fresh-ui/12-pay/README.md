# Payroll and Item Master review · 061–063

## Integration with main

The review below records the approved standalone build. The merged version keeps the original Payroll pages, My Payslips and component master from prompts 052–057. For reports, open Payroll costs at `/payroll/costs` or Reports at `/payroll/reports`. The new cost overview API is `GET /api/v1/pay/cost-overview`. The report views for runs, personal statements and wages are at `/payroll/statement-runs`, `/payroll/my-statement` and `/payroll/wage-statement`. The component master uses the original `/pay/components/:id/revisions` API. Payroll reports reuse the existing employee designation history. The migrations follow 057 in sequence and do not recreate the component or designation tables. The screenshots below are from the approved review before integration.

## Server changes

Each migration includes up and down scripts. API paths below start at `/api/v1`. The changes extend the existing report, file, numbering, workflow and revision services.

| Change and table | Migration | API | Verification | Result |
|---|---|---|---|---|
| Payroll lines and approved runs in `pay_runs` and `pay_lines` | 20261220051600_pay_reports | GET /pay/home, /pay/runs, /pay/runs/:id, /pay/wage-register | Payroll route reconciliation | Pass |
| Historical designation in `hr_designation_history` | 20261220051600_pay_reports | GET /pay/reports/cost-by-designation | Month boundary and restricted project test | Pass |
| Yearly and project costs from allocated run lines | 20261220051600_pay_reports | GET /pay/reports/yearly-cost, /cost-by-month, /cost-by-project, /cost-by-department, /trend under /pay/reports | Integer allocation and annual reconciliation | Pass |
| Payroll letterhead and approval history | 20261219080000_core_reports and 20261219090000_core_print_settings | GET /core/letterhead and /workflow/protocol/signoff | Single run, masked header and release authority tests | Pass |
| Sign-off and download log in `core_report_signoffs` | 20261219080000_core_reports | POST /core/report-signoffs and GET /core/report-downloads | Smoke walk found 20 distinct records for 20 exports. Another role received 403 | Pass |
| Cross-month sign-off in the same journal | 20261219080000_core_reports | POST /core/report-signoffs | Blank names, role labels and idempotent retry | Pass |
| Statutory inputs in `pay_statement_details` | 20261220051700_pay_statements | GET /pay/reports/pf, /esi, /pt, /tds under /pay/reports | Approved line sums, ESI coverage, state filter and fiscal YTD | Pass |
| Payment details in `pay_statement_details` | 20261220051700_pay_statements | GET /pay/reports/bank-transfer, /cash-pay, /no-bank under /pay/reports | Last four digits, IFSC, bank subtotals and cash amounts | Pass |
| Attendance and amounts from `hr_attendance`, `pay_lines` and `pay_statement_details` | 20261220051700_pay_statements | GET /pay/reports/attendance-vs-pay, /lop, /overtime under /pay/reports | Mismatch, hours and days tests | Pass |
| Warning groups from statements and personal pay through `hr_punch_profiles` | 20261220051700_pay_statements and 20261219190000_hr_punches | GET /pay/warnings, /pay/my-payslips | Only the signed-in staff link can retrieve an approved personal slip | Pass |
| Components in `pay_components` and `core_revisions` | 20261220051700_pay_statements and 20261218170000_core_revisions | GET and POST /pay/components, POST /workflow/tasks/:id/act and /workflow/instances/:id/resubmit | PAY series, replay, send-back remark, cycle 2 and supersession | Pass |
| Evidence linked to the approved revision | 20261218180000_core_file_meta | POST /core/files, POST and GET /core/record-files | Uploaded and read back a photo through the shared service | Pass |
| Payroll page access in `ui_navigation_entries` | 20261220051700_pay_statements | GET /ui/navigation | Permission audit and signed-in navigation | Pass |
| Items in `mdm_items` and review work in `mdm_work` | 20261220051800_mdm_register | GET /mdm/register with optional projectId | All six examples, project counts, denied role, approval history and seed replay | Pass |

The server accepts one month or a from/to range. Project scope applies before totals. Professional tax accepts a state and bank transfers accept a bank. The report permissions are `pay.report.bank` and `pay.report.statutory`. The company sign-off record also serves as the download journal entry. An approved salary run alone leaves the bank authorisation blank until a separate payment release is approved.

## Item Master seed

| Project | Items in use | New requests | Duplicate pairs | Missing HSN or GST |
|---|---:|---:|---:|---:|
| Lakeview Residency | 3,980 | 5 | 9 | 15 |
| NH-44 Bridge | 2,440 | 3 | 5 | 8 |

| Project | Record | Reference | State | Due in December 2026 | Owner | Step |
|---|---|---|---|---:|---|---|
| Lakeview | AAC block 600 × 200 × 150 | BLK-00128 · asked by stores | checking | 19 | Gopal R | Checked |
| Lakeview | Cement OPC 53 grade | CEM-00004 and CEM-00019 | merge needed | 15 | Admin CLS | Checked |
| Lakeview | Sri Balaji Tiles | GST and bank checked | approved | 17 | Padma L | Approved |
| NH-44 | Elastomeric bearing 500 × 400 | BRG-00012 · MR-0207 | checking | 20 | Gopal R | Checked |
| NH-44 | Krishna Piling bank change | Two checks required | on hold | 21 | Padma L | Checked |
| NH-44 | Fe 550D steel | ₹62,400 per tonne from 1 Jan 2027 · quotation | approved | 16 | Ravi S | Live |

The seed inserted 6,420 active items and 25 review records, including all six requested examples. It skipped zero examples. The 25 records cover eight item requests, fourteen duplicate pairs, one supplier, one bank change and one rate change. The seed uses the existing Admin CLS and Ravi S identities. The new module uses the existing finance approval chain for the demo. The two checks go to Accounts Manager and CFO. The supplier bank change was returned with a remark. The dashboard endpoint is reserved for the next prompt.

## Statement samples

December 2026, Lakeview Residency. Amounts and tax workings are fictional examples. The attendance register contains partial demo attendance. Each discrepancy is flagged. These readable files do not certify statutory filings or payment release.

| Statement | Sample values | Excel | PDF |
|---|---|---|---|
| PF statement | ₹6,000 employee PF, ₹6,500 employer PF, due 15 Jan 2027 | [Excel](pay-pf-2026-12-20-LVR-A.xlsx) | [PDF](pay-pf-2026-12-20-LVR-A.pdf) |
| ESI statement | ₹400 employee and ₹1,200 employer shares, one person outside coverage | [Excel](pay-esi-2026-12-20-LVR-A.xlsx) | [PDF](pay-esi-2026-12-20-LVR-A.pdf) |
| Professional tax | ₹1,000 for TS | [Excel](pay-pt-2026-12-20-LVR-A.xlsx) | [PDF](pay-pt-2026-12-20-LVR-A.pdf) |
| TDS | ₹2,500 for December and ₹22,500 since April | [Excel](pay-tds-2026-12-20-LVR-A.xlsx) | [PDF](pay-tds-2026-12-20-LVR-A.pdf) |
| Bank transfer list | ₹1,65,900 in two banks | [Excel](pay-bank-transfer-2026-12-20-LVR-A.xlsx) | [PDF](pay-bank-transfer-2026-12-20-LVR-A.pdf) |
| Cash pay list | ₹40,200 with space for a signature or thumbprint | [Excel](pay-cash-pay-2026-12-20-LVR-A.xlsx) | [PDF](pay-cash-pay-2026-12-20-LVR-A.pdf) |
| No bank account | One unverified account, ₹40,200 | [Excel](pay-no-bank-2026-12-20-LVR-A.xlsx) | [PDF](pay-no-bank-2026-12-20-LVR-A.pdf) |
| Attendance against pay | 120 payable days and 6 register days, five differences | [Excel](pay-attendance-vs-pay-2026-12-20-LVR-A.xlsx) | [PDF](pay-attendance-vs-pay-2026-12-20-LVR-A.pdf) |
| Loss of pay days | 10 days, ₹17,000.01 | [Excel](pay-lop-2026-12-20-LVR-A.xlsx) | [PDF](pay-lop-2026-12-20-LVR-A.pdf) |
| Overtime register | 10 hours, ₹1,200 | [Excel](pay-overtime-2026-12-20-LVR-A.xlsx) | [PDF](pay-overtime-2026-12-20-LVR-A.pdf) |

## Screen review

| Screen | Pattern | Phone | Desktop |
|---|---|---|---|
| Home | Dashboard | [360 px](home-360.png) | [1280 px](home-1280.png) |
| Reports | Report selection and preview | [360 px](reports-360.png) | [1280 px](reports-1280.png) |
| Payroll runs | Work rows with approval details | [360 px](runs-360.png) | [1280 px](runs-1280.png) |
| Pay components | Form with revision history, photos and approvals | [360 px](components-360.png) | [1280 px](components-1280.png) |
| Payroll warnings | Grouped exceptions | [360 px](warnings-360.png) | [1280 px](warnings-1280.png) |
| My payslips | Personal record | [360 px](my-payslips-360.png) | [1280 px](my-payslips-1280.png) |
| Wage register | Register | [360 px](wage-register-360.png) | [1280 px](wage-register-1280.png) |
| PF statement | Report register | [360 px](pf-360.png) | [1280 px](pf-1280.png) |
| ESI statement | Report register | [360 px](esi-360.png) | [1280 px](esi-1280.png) |
| Professional tax | Report register | [360 px](pt-360.png) | [1280 px](pt-1280.png) |
| TDS | Report register | [360 px](tds-360.png) | [1280 px](tds-1280.png) |
| Bank transfer list | Report register | [360 px](bank-transfer-360.png) | [1280 px](bank-transfer-1280.png) |
| Cash pay list | Report register | [360 px](cash-pay-360.png) | [1280 px](cash-pay-1280.png) |
| No bank account | Report register | [360 px](no-bank-360.png) | [1280 px](no-bank-1280.png) |
| Attendance against pay | Report register | [360 px](attendance-vs-pay-360.png) | [1280 px](attendance-vs-pay-1280.png) |
| Loss of pay days | Report register | [360 px](lop-360.png) | [1280 px](lop-1280.png) |
| Overtime register | Report register | [360 px](overtime-360.png) | [1280 px](overtime-1280.png) |

Additional home views at [390 px](home-390.png) and [768 px](home-768.png).

## Layout and boundaries

The check covered the Payroll home plus 16 routes. The checkout had Home and Reports, with no separate source or route list for the other 15 pages. The route set above follows the available workflow and report descriptions. Verify this selection with the original screen list when it is available. The ten statements and the wage register use a common report view, with tables or cards and shared download controls. Warning groups and personal slips are read-only sections. Runs use the shared WorkRow and ApprovalProtocol. Components use RevisionBadge, ApprovalProtocol and RecordFiles. The dashboard uses the shared server home builder and Payroll-specific charts. The full WorkList and DetailPanel pair is absent on Runs and Warnings. The paired kit includes task due dates and workflow steps that these registers do not supply.

Reviewed the home at 390 and 1280 px. The repository and attachments did not include `12-pay-phone.png`, `12-pay-web.png` or a separate `001-RULES.md`. The reference comparison remains open. The review used `docs/erp/CLS_FULLSTACK_RULES.md` and the existing app shell. The sign-off block and stamp are generated through the shared print kit.

There were no separate government filing generators or transfer batch tables in the checkout. The bank list uses the batch reference and masked account suffix stored against each demo line. No filing or bank submission was created. PF, ESI, PT and TDS figures are demonstration workings. The TDS view uses approved line deductions since April. It does not issue a tax certificate. Paid days use days marked present in the HR register. The data has no separate paid-leave ledger in these lines.

## File guide

Paths are relative to the repository root. The migration pairs are listed in the server table. The earlier Payroll foundation and samples are documented in [058–060](../059/README.md).

| File | Change |
|---|---|
| `src/server/modules/pay/index.js` | Registered the statement and component tables. |
| `src/server/modules/pay/statements.js` | Stored the workings and built the ten readable layouts, subtotals and discrepancy labels. |
| `src/server/modules/pay/catalog.js` | Defined report keys, groups and permissions. |
| `src/server/modules/pay/costs.js` | Accepted a single month alongside existing ranges and financial years. |
| `src/server/modules/pay/service.js` | Joined approved lines to staff and attendance, calculated fiscal totals and enforced scope. |
| `src/server/modules/pay/components.js` | Implemented revision submissions, component history, project checks and personal payslips. |
| `src/server/modules/pay/provision.js` | Registered the component revision owner with the approval service. |
| `src/server/modules/pay/routes.js` | Exposed components, warnings and self-service reads. |
| `src/server/modules/core/reports.js` | Masked company PAN and GSTIN in signed Payroll downloads. |
| `src/server/modules/core/flags.js` | Registered the Item Master gate for test, development and demo seeding. |
| `src/server/modules/core/numbering/repository.js` | Kept existing series first when new categories are registered. |
| `src/server/modules/mdm/index.js` | Declared the module and table ownership. |
| `src/server/modules/mdm/routes.js` | Registered the scoped read-only register endpoint. |
| `src/server/modules/mdm/service.js` | Validated item imports and review requests, used numbering and approvals and returned project counts. |
| `src/server/modules/registry.js` | Mounted Item Master. |
| `src/server/app.js` | Connected the Item Master workflow resolver. |
| `seeds/demo/pay.js` | Added statement inputs and two approved component baselines. |
| `seeds/demo/mdm.js` | Seeded fixed item codes, review work, owner identities and approval actions. |
| `seeds/demo/two-projects.js` | Called seedMdmRows from the opt-in two-project fixture. |
| `src/client/modules/pay/index.js` | Registered the 15 additional Payroll routes. |
| `src/client/modules/pay/Payroll.jsx` | Linked the routes and shared statement previews and loading states. |
| `src/client/modules/pay/Part.jsx` | Built the register, approval, component, warning and personal slip pages. |
| `src/client/modules/pay/api.js` | Read records and submitted components with retry keys. |
| `src/client/modules/pay/labels.js` | Added Telugu labels. |
| `src/client/modules/pay/pay.css` | Added responsive layouts, form targets and loading skeletons. |
| `src/client/platform/shell/AppShell.jsx` | Passed the current Payroll page definition to the routed view. |
| `scripts/fullstack_smoke.mjs` | Exercised statement logs, files, send-back and approval cycle 2 over HTTP. |
| `scripts/permission-audit.mjs` | Included the new routes in the audit. |
| `tests/pay.test.js` | Reconciled money and days, checked masks, self-service isolation, project scope and idempotent writes. |
| `tests/demo-two-projects.test.js` | Verified the six examples, project totals, audit record counts and replay. |
| `tests/foundation-start.test.js` | Updated migration, audit and flag expectations. |
| `e2e/pay-home.spec.js` | Checked Home and 16 routes, approvals, files, bank filtering and 20 generated downloads. |
| `e2e/numbering.spec.js` | Verified the original CEM default and new BLK and BRG previews. |
| `docs/erp/DB_CHANGES.md` | Documented the migration pairs. |
| `docs/erp/FLAGS.md` | Documented ff.mdm.register alongside ff.pay.p2402. |
| `docs/erp/PERMISSION_BASELINE.json` | Added scoped component, own-slip and register permissions. |

## Checks

The demo database contained 40 runs, 200 pay lines, 100 statement detail records and two component baselines. Both modules were enabled for development, test and CLS Infra. Run the browser capture with `PAY_REVIEW=audit-reports/fresh-ui/12-pay npx playwright test e2e/pay-home.spec.js e2e/pay-pages.spec.js`.

| Check | Result |
|---|---|
| Fresh migrate and two opt-in seeds | 42 migrations. First run wrote 28,933 rows including audit. Second run wrote zero. |
| Migration tests | 59 passed. |
| Database lint | 95 tables checked. |
| Database verification | The repository has no erp:schema-diff script. erp:db-check compared a clean schema, verified 42 checksums, foreign keys, integrity and the company audit chain. |
| Permission audit | Passed for 30 roles and 80 permission keys. |
| Full-stack smoke | Passed, including all 20 download records, a linked photo, a returned and resubmitted revision, and audit verification. |
| Payroll and numbering browser run | Nine passed on mobile, tablet and desktop. Checks include 360, 390, 768 and 1280 px, XL text, touch targets and console errors. |
| Files inspected | Ten PDFs and ten Excel documents passed header, period, project, totals, page and signature checks. All 36 PNG widths verified. |
| Lint, typecheck and production build | Passed. Vite emitted warnings for dependency-level use client directives in lucide-react. |
| Final unit run | 134 passed, including seven Payroll tests. |
| Full browser run | 215 passed. One tablet Workdesk settings test timed out waiting for the Spacing control. All six Payroll cases passed in the combined run. |
| Route check | All 114 cases passed on mobile, tablet and desktop. |
| Fresh browser rerun | All 18 tests in pay-home, pay-pages and workdesk-kit passed, including the tablet Spacing case. All 216 browser cases passed across the two runs. |
| Cross-format totals | The totals rows of all ten PDFs matched the respective workbook cells to the paise. |

The original default item preview changed when the new BLK series sorted first. The registration order now preserves the original default. The browser verifies CEM, BLK, BRG and STL. A second regression test covers submitted components. Before the first approval, the component list uses workflow status because revision zero is only created at approval.

Visual approval: approved by the owner
