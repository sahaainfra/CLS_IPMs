# 051B · My Day and server attendance

GET `/api/v1/ui/my-day` reads the signed-in person's work, due approvals, attendance and photo queue for authorized projects. The new gate is `ff.ui.p0311`. The migration adds gate and navigation rows without adding columns or permissions. Attendance requires an eligible HR profile and punch rights. GET and POST `/api/v1/hr/punch` remain the source of punch records. Offline punches use the existing device queue and show “Waiting to send”.

The device-only demo requires explicit attendanceDemo=on in the standalone frame. Site and quality visits remain empty until their modules register them. The mobile tests use fixture users and simulated geolocation.

## Database

The migration pair is `migrations/20261220050000_ui_my_day.up.sql` and `migrations/20261220050000_ui_my_day.down.sql`. The up script installs the change. The down script reverses it. Both are tracked in `docs/erp/DB_CHANGES.md`.

## Files

- `src/server/modules/ui/myDay.js` — Filters daily data by date, user and project and registers optional sections.

- `src/server/modules/ui/index.js` — Mounts the personal endpoint and work routes.

- `src/server/modules/core/flags.js` — Registers both personal page gates.

- `seeds/demo/home.js` — Makes the Lakeview review due today in fresh demo data.

- `src/client/platform/shell/AppShell.jsx` — Routes signed-in users to the server pages and gates the standalone demo.

- `src/client/platform/shell/useNavigation.js` — Retains the current selection during a same-user, same-scope refresh.

- `src/client/modules/ui/PersonalWork.jsx` — Renders daily sections and reuses the HR punch form.

- `src/client/modules/ui/personal.css` — Keeps cards, controls and the work sheet compact.

- `src/client/modules/ui/personalLabels.js` — Supplies Telugu labels alongside English.

- `e2e/app-frame.spec.js` — Checks navigation, due work, role-based attendance and device sizes.

- `e2e/compact-layout.spec.js` — Exercises the explicitly enabled standalone demo.

- `e2e/signin.spec.js` — Checks the real daily view for a user without a punch profile.

- `tests/my-day.test.js` — Verifies section filtering and server punch persistence.

- `tests/helpers/catchup.js` — Provides authenticated requests against an isolated demo database.

## Verification

- Migration, rollback and repeatability checks passed. The database verified 47 migration checksums, 108 tables, foreign keys and the company audit chain. The second demo seed wrote zero rows.
- The permission audit passed with 30 roles and 80 permissions. All 59 foundation tests passed.
- Lint, type checking, production build, bundle budget and the full-stack API smoke walk passed.
- The first shared test run reached the login rate limit. Isolated personal test databases resolved the conflict without changing application limits. The final npm test run passed all 144 unit tests and all 237 browser tests, including app-frame and agentic, with no skips.
- All 126 route checks passed. The new pages were tested at 360, 390, 768 and 1280 pixels, including enlarged text and 44-pixel touch targets. Offline day close synchronized once on each browser profile.

## Screenshots

[attendance-1280](fresh-ui/051B/attendance-1280.png)

[attendance-360](fresh-ui/051B/attendance-360.png)

[attendance-390](fresh-ui/051B/attendance-390.png)

[attendance-768](fresh-ui/051B/attendance-768.png)

[my-day-1280](fresh-ui/051B/my-day-1280.png)

[my-day-360](fresh-ui/051B/my-day-360.png)

[my-day-390](fresh-ui/051B/my-day-390.png)

[my-day-768](fresh-ui/051B/my-day-768.png)

Visual approval: pending with the owner
