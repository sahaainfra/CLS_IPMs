# 057 · Pay components master

## Back end

- `migrations/20261220051500_pay_components.up.sql` adds two indexed tables, the Master Data navigation entry and three flag defaults. It leaves existing payroll documents intact.
- `migrations/20261220051500_pay_components.down.sql` reverses the new tables, navigation entry and migration-owned flag defaults. Archive the records and their approval history before rollback.
- `pay_components` stores one immutable definition per revision, with company, project, code, name, type, taxable, PF wage, ESI wage, PT, calculation method, sort order, effective date, active flag and standard audit columns.
- `pay_run_components` links a submitted salary or wage run to each selected definition once. It also carries company and audit columns.
- `core_revisions` keeps the original component ID as the entity key and the individual definition ID as the record ID. The existing revision service records Rev 0, reasons, approvals and supersession.
- `GET /api/v1/pay/components` lists the latest approved definitions by project, with optional q and type filters. Each row includes the stable ID, current revision ID and effective date.
- `GET /api/v1/pay/components/:id/history` returns revision summaries, status, approval history, workflow IDs, editing rights and allowed reason types.
- `POST /api/v1/pay/components/:id/revisions` takes projectId, revisionId, reasonType, reason and changes. It validates the fields and opens and submits a revision atomically. Retrying the same request with the same Idempotency-Key replays the response.
- `GET /api/v1/pay/pages/runs` and its detail and register views return componentVersions. Drafts use the most recent approved definition effective on the run date. Inactive definitions are excluded after selection.
- `GET /api/v1/pay/pages/wage-runs` and its detail and register views use the same selection rule.
- `POST /api/v1/pay/pages/runs/:id/submit` saves the reviewed versions in the submission transaction.
- `POST /api/v1/pay/pages/wage-runs/:id/submit` saves the reviewed wage-run versions in the same way.
- `GET /api/v1/ui/navigation` includes the new page only for permitted users with the feature enabled.

### Approval and access

The master has a dedicated read permission, `mdm.record.view`. Its default roles follow payroll readers (PAY, HRMGR, PM, PD and DIR). A revision also requires `pay.payroll.create` (PAY or HRMGR), the shared revision permissions and access to the project. The feature flag `ff.mdm.p16608` is on for development, tests and the demo company and off by default.

The HR_PAY chain sends pay.component revisions to the HR Manager and then the Director. A second open revision is blocked. The platform checks the submitted definition at final approval, emits `core.revision.approved` and records the `workflow.pay.component.approved` final act for Payroll. Changing a master does not move money. Existing salary and wage approvals retain their Accounts posting events.

### Server tests

Both tests in `tests/pay-components.test.js` passed against the real HTTP server. They cover validation, the feature gate, project isolation, denied reads and writes, request replay, conflicting keys, send-back, resubmission, both approvals, effective dates, inactivation and retention of submitted and approved run definitions. All 168 unit tests passed.

## Files changed

- `src/server/modules/pay/components.js` validates definitions, owns revisions and resolves versions for runs.
- `src/server/modules/pay/index.js` registers both tables and the workflow and revision resolvers.
- `src/server/modules/pay/routes.js` registers all three master endpoints and the replay guard.
- `src/server/modules/pay/documents.js` attaches version data to runs and shows it to reviewers.
- `src/server/modules/eng/validators.js` accepts the exact dotted document type pay.component alongside existing types.
- `src/server/platform/revisions/index.js` shares document validation and uses the component code and name in review.
- `src/server/platform/events/index.js` recognizes component approval events and assigns alerts to Payroll.
- `src/server/modules/core/flags.js` registers the gate and allows the existing demo override.
- `src/server/modules/ui/navigation.js` adds the Telugu menu label.
- `src/shared/payComponents.js` shares valid types, calculation methods, switches and the master path.
- `seeds/demo/pay-pages.js` submits and approves nine baseline definitions per project before payroll, using LVR-A and NH44-B.
- `src/client/modules/mdm/CommonMasterPage.jsx` adds search, four filters, status, salary structure links, revision history and submission.
- `src/client/modules/mdm/payComponents.css` scopes the compact list and form styles to this master.
- `src/client/modules/mdm/labels.js` supplies English and Telugu labels.
- `src/client/platform/shell/AppShell.jsx` opens the permission-checked page at /admin/master-data/common/pay-components.
- `src/client/platform/workdesk/ModuleHome.jsx` exposes an optional header menu.
- `src/client/modules/pay/home/PayHomePage.jsx` uses that slot for the authorized Pay components list link.
- `src/client/modules/pay/labels.js` translates the header menu.
- `src/client/modules/pay/pay.css` sets the Payroll menu position and touch size.
- `tests/foundation-start.test.js` checks the new migration, gate and audit count.
- `e2e/pay-components.spec.js` checks the real app on mobile, tablet and desktop.
- `docs/erp/PERMISSION_BASELINE.json` records role grants for the new permission.
- `docs/erp/DB_CHANGES.md` records the migration.
- `docs/erp/FLAGS.md` lists the flag defaults.
- `docs/erp/NAMES_MAP.md` records names and ownership.
- `docs/erp/CLS_FULLSTACK_STATUS.md` updates the route, migration and table totals.

## Checks

- Migration and database verification passed with 59 migrations. Both database integrity and the company audit chain passed.
- The two demo seeds wrote 9,260 rows including audits on a fresh database and zero on the second run.
- Database lint passed for 140 tables. Permission audit counted 418 method and path pairs, 32 roles and 91 permissions.
- The migration suite passed all 59 tests.
- An upgrade test on a copy of the Prompt 056 demo database applied only migration 059, preserved both approved payroll documents, added 18 definitions and left the second seed with zero writes.
- Lint, type checking, the production build and the bundle budget passed. Vite reported a non-blocking module directive warning from lucide-react.
- The browser suite ran in two groups. All 111 non-route tests passed under `npm test`, including the compact layout and shell visual checks. All 153 route tests passed under `npm run erp:route-check`. The total was 264 browser tests with no failures.
- The new Playwright spec passed all three device projects. The 360, 390, 768 and 1280 px screens passed noOverflow and bigEnough at standard and XL text sizes. The checks cover search, chips, menu access, the salary structures destination, submitting for approval, opening the protocol and denied navigation.

## Scope

There was no shared Master Data screen or component master in the repository. The existing /payroll/components page stores salary structures. Each link opens that page in the component's project. The new master uses the existing workdesk and leaves other masters and the five phone actions unchanged. The referenced design images were unavailable, so the review uses the written requirements and current app styles.

The master records calculation methods and tax applicability. Payroll keeps its existing pay calculations. This change adds no tax rates or formula evaluator. A new run captures the active project definitions at submission. Runs approved before the migration remain intact with no invented historical links.

## Screenshots

![Mobile master at 360 px](fresh-ui/057/pay-components-360.png)

![Desktop master at 1280 px](fresh-ui/057/pay-components-1280.png)

Visual approval: pending with the owner
