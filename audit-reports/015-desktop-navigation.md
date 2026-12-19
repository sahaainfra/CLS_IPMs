# 015 · Server-backed desktop navigation and project context

## Server

Migration `20261219000000_ui_navigation` adds three tables.

- `ui_navigation_entries` stores page paths, icons, order, flags and permissions. Register future pages with additive migration rows. The permission audit validates every entry.
- `ui_context` stores one selected project per company and person. Repeating the same choice creates no additional audit entry.
- `msg_receipts` holds per-person message delivery and read status. The msg module counts unread receipts only for permitted projects. No live delivery worker exists yet, so accounts without receipts show zero unread messages.

The new endpoints use the existing ff.ui.p0307 flag and ui.home.view permission. Each registered page also checks its own flag and permission.

- GET `/api/v1/ui/navigation` returns permitted groups, page counts, icon keys and scan availability.
- GET `/api/v1/ui/navigation/registry` returns the caller's permitted route definitions, including hidden routes.
- GET `/api/v1/ui/context-options` resolves projects and the saved selection against active roles.
- PUT `/api/v1/ui/context` validates and audits the selected project. The value all selects the caller's permitted projects.
- GET `/api/v1/ui/bell` counts open work and unread chat receipts and returns up to ten recent items. Alerts use existing work timestamps, with the due date as a fallback.
- GET `/api/v1/ui/search` searches the person's permitted work.
- GET `/api/v1/ui/search/commands` searches permitted menu actions.

The navigation tests use real sessions for Kiran J and Ravi S. They check project isolation, flag and permission filtering, group counts, invalid search input, saved context and unread receipt scope. New read-only navigation permissions cover Quality, Safety and Tenders. They do not grant business writes.

## Screens

- AppShell.jsx loads signed-in project choices and connects the toolbar, command palette, bell, Chat and scan sheet to server data.
- ShellParts.jsx maps server icon keys, remembers expanded groups, marks the current page, restores focus and handles Escape with text in the search field.
- useNavigation.js cancels stale requests and debounces typed searches. The shared API helper encodes query parameters.
- shell.css keeps the compact 264 px sidebar and enlarges small controls to 44 px. Tablet controls use icons to fit enlarged text.
- labels.js includes Telugu group names. The isolated role-switching demo shell keeps its local fixtures. Signed-in views use the server.

The separate nav.js, ContextSwitcher and CommandPalette files named in the prompt were absent. Their existing equivalents live in the shell and ProjectSwitch. Compared with F1, the approved plain product name replaces the logo and subtitle. Page visibility depends on the signed-in role. Later business modules still use their existing landing screens.

## Visual review and checks

The shell visual script saves PNG files and does not assert Playwright snapshots. I compared the 31 captures with the preceding shell captures. Sidebar and top controls changed across desktop and tablet pages. On phones the group touch areas changed, and some images reflect date, text and focus changes. The report adds signed-in Home, project group, menu, palette and scan captures at their applicable widths. Existing sample pictures were left in place.

The first full and route runs exposed a gallery selector that matched the new sidebar entry as well as the gallery tab. The corrected test selects the tab inside Files and photos. The test suite uses an in-memory API, with external delivery disabled.

The independent route check passed 51 tests.


## Verification

- The migration check passed all 58 tests. Database checks, schema lint and the permission audit passed. The second demo seed wrote zero rows.
- Lint, type checking and production build passed.
- The full test run passed 87 unit and integration tests and 126 browser tests. The focused run passed 18 browser tests.
- Phone checks use resized Chromium windows. Physical touch and native screen reader speech still need device testing.

## Screenshots

- [nav-group-1280](fresh-ui/step-02-frame/nav-group-1280.png)
- [nav-home-1280](fresh-ui/step-02-frame/nav-home-1280.png)
- [nav-home-360](fresh-ui/step-02-frame/nav-home-360.png)
- [nav-home-390](fresh-ui/step-02-frame/nav-home-390.png)
- [nav-home-768](fresh-ui/step-02-frame/nav-home-768.png)
- [nav-menu-360](fresh-ui/step-02-frame/nav-menu-360.png)
- [nav-menu-390](fresh-ui/step-02-frame/nav-menu-390.png)
- [nav-menu-768](fresh-ui/step-02-frame/nav-menu-768.png)
- [nav-scan-1280](fresh-ui/step-02-frame/nav-scan-1280.png)
- [nav-scan-360](fresh-ui/step-02-frame/nav-scan-360.png)
- [nav-scan-390](fresh-ui/step-02-frame/nav-scan-390.png)
- [nav-scan-768](fresh-ui/step-02-frame/nav-scan-768.png)
- [nav-search-1280](fresh-ui/step-02-frame/nav-search-1280.png)
- [nav-search-360](fresh-ui/step-02-frame/nav-search-360.png)
- [nav-search-390](fresh-ui/step-02-frame/nav-search-390.png)
- [nav-search-768](fresh-ui/step-02-frame/nav-search-768.png)

Visual approval: approved by the owner for the queued tasks
