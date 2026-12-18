# 014 · Shared workdesk kit and per-user display preferences

## Server

- Migration `20261218230000_ui_preferences` creates `ui_preferences` with one record per company and person. It adds company and user indexes. No demo preference rows are required.
- GET `/api/v1/ui/preferences` reads the current person's settings. Defaults are normal text, compact spacing and menu groups 0 and 2.
- PATCH `/api/v1/ui/preferences` accepts partial changes to textSize, density and openGroups. It validates fields, applies the existing ui.home.view permission and ff.ui.p0307 flag, checks project scope and audits changes. Repeating the same patch leaves the row and audit trail unchanged.

Tests cover permission denial, project boundaries, field validation, account separation and idempotent writes. Real browser requests verify a 422 error beside Spacing, a 403 no-permission view and persistence after reload.

## Workdesk changes

- `src/client/platform/api/client.js` sends the session, chosen project and write key. It unwraps data and distinguishes 403, 404, 409 and 422 responses.
- `ApiState.jsx` displays request errors and labels individual field errors.
- `usePreferences.js` reads and writes server choices, with local storage for offline use.
- `AppShell.jsx` adds spacing to account settings and connects text size, navigation and project selection.
- `ShellParts.jsx` shares expanded desktop menu groups with the workspace.
- `shell.css` widens the Home breadcrumb touch area to at least 44 px.
- `modules/ui/index.js` registers the hidden workdesk route with the dashboard permission. Signed-in administrators use ui.workdesk.view.
- `modules/ui/home/labels.js` adds Telugu labels and messages.
- `ModuleHome.jsx` loads configured rows, cancels outdated requests and checks permissions for tiles and row actions.
- `useModuleHome.js` uses the shared API helper for dashboard reads.
- `workFilters.js` handles tile visibility and converts status and date fields supplied by module configurations.
- `WorkList.jsx` translates group counts and the empty state.
- `DetailPanel.jsx` shows the next step and translates labels.
- `workdesk.css` applies card spacing, sticky action clearance, readable wrapping and optional comfortable density.

The existing project switch, step bar, chart and phone bar remain shared. The shell supplies the active project. The signed-in kit loads the current person's work. The isolated sample shell shows both projects with example rows for keyboard and visual checks.

## Visual review

F1 and F2 informed the card and chip review. The separate WorkDesk reference files, design component folder, chart folder, UI V3 standard and cls-page-helpers script named in the brief were absent. The existing shell, workdesk components, admin-checks everySize helper and direct button measurements were used.

The shell visual test captures PNGs directly and has no Playwright snapshot assertions. No snapshot baselines were regenerated. The old reference captures predate the approved plain name and centered Chat button. The workdesk and project pages show separate phone cards and the detail view shows the next step. Other older references remain in place. The new settings screen is included. Expected 403 and 422 responses are exercised separately from normal console checks.

The route check passed 48 tests. Updated reference images are limited to workdesk, projects and record at 360, 390, 768 and 1280 px. The four preferences images are new.


## Verification

- The migration check passed all 58 tests. Database checks, schema lint and the permission audit passed. The second demo seed wrote zero rows.
- Lint, type checking and production build passed.
- The full test run passed 85 unit and integration tests and 123 browser tests. The focused run passed 21 browser tests.
- Phone checks use resized Chromium windows. Hardware keyboards, SMS autofill and native screen reader speech need device testing.

## Screenshots

- [preferences-1280](fresh-ui/step-02-frame/preferences-1280.png)
- [preferences-360](fresh-ui/step-02-frame/preferences-360.png)
- [preferences-390](fresh-ui/step-02-frame/preferences-390.png)
- [preferences-768](fresh-ui/step-02-frame/preferences-768.png)
- [projects-1280](fresh-ui/step-02-frame/projects-1280.png)
- [projects-360](fresh-ui/step-02-frame/projects-360.png)
- [projects-390](fresh-ui/step-02-frame/projects-390.png)
- [projects-768](fresh-ui/step-02-frame/projects-768.png)
- [record-1280](fresh-ui/step-02-frame/record-1280.png)
- [record-360](fresh-ui/step-02-frame/record-360.png)
- [record-390](fresh-ui/step-02-frame/record-390.png)
- [record-768](fresh-ui/step-02-frame/record-768.png)
- [workdesk-1280](fresh-ui/step-02-frame/workdesk-1280.png)
- [workdesk-360](fresh-ui/step-02-frame/workdesk-360.png)
- [workdesk-390](fresh-ui/step-02-frame/workdesk-390.png)
- [workdesk-768](fresh-ui/step-02-frame/workdesk-768.png)

Visual approval: approved by the owner for the queued tasks
