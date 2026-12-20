# 051G · My profile and assigned work

Open My profile from the account menu, initials or More. GET `/api/v1/ui/me/profile` reads the caller's sections in project scope. PUT `/api/v1/ui/me/profile/layout` saves that person's section order and visibility with a version check. A user with `ui.profile.team.view` must also be in the reporting line. A manager sees reduced work details. Private records stay with the employee and authorized HR roles.

The screen groups allowed menu destinations, identifies newly accessible pages and shows assigned work, suggestions, outstanding approvals, the week, personal records, cover and totals. Role-based order is the default. On a phone, work appears first. Personal assignments feed the same work list and bell. `registerProfileSection` lets later modules add scoped sections. The new gate is `ff.ui.p0313`. Section options use `ui.opt.profile_*`.

## Scope and dependencies

Project roles supply fallback reporting lines until the organization structure is populated. The profile uses initials where no usable photo exists. Private payslips and meetings need an authorized source record. The test inserts a private payslip and checks self, manager, peer and HR access. The live payroll register supplies no individual payslip documents yet. Budget data belongs to Step 12. The referenced profile designs were absent.

## Database

The migration pair is `migrations/20261220050500_my_profile.up.sql` and `migrations/20261220050500_my_profile.down.sql`. The up script installs the change. The down script reverses it. Both are tracked in `docs/erp/DB_CHANGES.md`.

Each table includes id, company_id, created_at, created_by, updated_at, updated_by, deleted_at and version. The additional columns follow.

- `ui_profile_layouts` — person, ordering, hidden

- `ui_profile_records` — project_id, person, kind, event_on, title, record_link

- `ui_reporting_lines` — project_id, person, manager

## Files

- `src/server/modules/updates/profile.js` — Assembles current profile data and enforces privacy.

- `src/server/modules/ui/navigation.js` — Distinguishes Account details from My profile while retaining both routes.

- `src/server/modules/ui/repository.js` — Resolves today's assignment and delegation metadata.

- `src/server/modules/ui/agentic.js` — Maps effective ownership to the board and its permissions.

- `src/server/modules/hr/leave.js` — Exposes the existing leave balance calculation.

- `src/client/modules/updates/Pages.jsx` — Renders the profile, navigation chips, team view and layout controls.

- `src/client/modules/ui/WorkBoard.jsx` — Shows assignment and handover context.

- `src/client/platform/shell/AppShell.jsx` — Loads the three new pages under the existing navigation rules.

- `src/client/platform/shell/ShellParts.jsx` — Opens My profile from the sidebar initials.

- `src/client/platform/api/client.js` — Accepts namespaced work and suggestion identifiers.

- `tests/my-profile.test.js` — Checks role changes, restricted records, project scope and layout versions.

- `e2e/my-profile.spec.js` — Verifies the layout and saves a change.

- `src/client/modules/updates/labels.js` — Supplies shared English and Telugu text.

- `src/client/modules/updates/updates.css` — Keeps the shared panels compact and enforces minimum touch sizes.

- `src/server/modules/updates/index.js` — Registers the service and the settings protocol.

- `src/server/modules/updates/store.js` — Resolves company, user, project and audit context.

## Verification

- The fresh demo database applied 52 migrations. Reseeding wrote zero additional rows. Integrity, foreign keys, checksums and the company audit chain passed.
- The migration suite passed 59 checks. Database lint checked 132 tables. The permission audit checked 26 IAM routes, 30 roles and 83 permissions.
- Lint, type checking, production build and bundle limits passed. The API smoke walk passed 68 HTTP checks.
- Focused browser checks covered 360, 390, 768 and 1280 px, standard and enlarged text, page width and touch targets.
- The final unit run passed 151 tests. The full browser run passed 250 of 252 on the first run. The tablet HR home and mobile designation and site-proof tests both passed on fresh servers. A separate desktop export rerun also passed.
- The separate final route suite passed all 141 checks, including both HR cases. The HTML review files loaded all 32 screenshots with zero horizontal overflow at each of the four widths.

## Screenshots

[my-profile-1280](fresh-ui/051G/my-profile-1280.png)

[my-profile-360](fresh-ui/051G/my-profile-360.png)

[my-profile-390](fresh-ui/051G/my-profile-390.png)

[my-profile-768](fresh-ui/051G/my-profile-768.png)

Visual approval: pending with the owner
