# 052 · Payroll dashboard

## Back end

- Migration `20261220051000_pay_home` adds reversible wages, staff and employer contribution cost columns in integer paise to pay_periods. These costs are distinct from the total statutory dues. The menu moves from /payroll to /pay/home with the existing pay.payroll.view and ff.pay.p0801.
- `GET /api/v1/pay/home?projectId=all` uses the shared buildHome service, current scoped period, project totals, chips, work rows, step bar, chart and time. The same endpoint supplies source lists and drill-down records, with bank details from /pay/no-bank.
- `GET /api/v1/pay/register` retains its original fields and adds the source period, owner and cost breakdown.
- `GET /api/v1/ui/launchpad` uses project counts from payroll. `GET /api/v1/ui/home/needs-you` includes assigned work and the pending overtime approval.
- The existing registered Payroll close item checks approved payroll and statutory calculation. The dashboard shows the shared close block and overdue lines. Tests cover missing approval and escalation. Previous-period comparisons appear when prior samples exist.
- Server tests in `tests/pay-home.test.js` passed for both projects and each project, owner work, denied access, formatting, workflow and MIS escalation.

## Changed files

- `src/server/modules/pay/home.js` builds the scoped dashboard.
- `src/server/modules/pay/index.js` mounts it and extends the register.
- `src/server/modules/pay/provision.js` loads splits and creates unique assigned tasks.
- `seeds/demo/pay.js` supplies the two project splits.
- `src/server/modules/ui/routes.js` registers launchpad counts.
- `src/server/modules/ui/home.js` checks the payroll flag for tasks.
- `src/server/modules/ui/navigation.js` translates the menu.
- `src/server/modules/ui/phone.js` uses the new destination.
- `src/server/modules/core/reports.js` checks download rights and chooses Payroll sign-off.
- `src/client/modules/pay/index.js` registers the dashboard first.
- `home/homeConfig.js` formats rupees and maps rows, permissions and actions.
- `home/PayHomePage.jsx` uses ScopedHome and ModuleHome with source detail views.
- `labels.js` adds Telugu translations and `pay.css` keeps the tiles compact.
- `AppShell.jsx` lazy loads Payroll and preserves the previous link.
- `WorkList.jsx` shows the existing list title for Payroll.
- `ModuleHome.jsx` places the phone action under the tiles when runs are enabled.
- `Dashboard.jsx` uses the payroll approval chain for snapshots.
- `scripts/permission-audit.mjs`, `tests/foundation-start.test.js` and the ERP registers cover the new route, migration and seed.
- `e2e/pay-home.spec.js` exercises project changes, denied navigation, chips, detail, drill-downs, XL text and touch sizes.

## Verification

December totals matched ₹1.62 Cr payroll, 17 gaps, 9 missing accounts and ₹18.2 L due. The six records and chart came from the demo database. The design PNGs were absent. The layout follows the written brief. The optional photo, direct next-step and reminder actions have no existing payroll handlers. Run payroll now opens the draft form from 053. The bank tile uses the open runs from 056.

## Combined checks

- All 58 migrations applied. The second demo seed wrote zero rows. Database integrity, foreign keys, migration checksums and audit chains passed.
- Schema lint checked 138 tables. Permission audit matched 415 method and path pairs across 32 roles and 90 permissions.
- The 59 migration checks and 166 unit and integration tests passed. The migration tests are part of the full unit suite.
- ESLint, TypeScript, the production build and the JavaScript bundle budget passed.
- All 261 browser checks passed including reruns. The first pass had 258 successes. The mobile OTP check was isolated from shared cooldown state, the standalone Payroll link was fixed, and the HR navigation check was rerun after a page reload interrupted it.

## Screenshots

![Payroll at 360 px](fresh-ui/052/payroll-360.png)
![Payroll at 390 px](fresh-ui/052/payroll-390.png)
![Payroll at 768 px](fresh-ui/052/payroll-768.png)
![Payroll at 1280 px](fresh-ui/052/payroll-1280.png)

Visual approval: pending with the owner
