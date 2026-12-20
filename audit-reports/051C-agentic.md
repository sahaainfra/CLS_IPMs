# 051C · Agentic Work Management

Open `/agentic` under My work. Choose personal, team or project scope within your access. The board shows the same filtered rows as the daily counts. Each action records the actor, time and remark. Completed records are locked. Other modules retain their own editing rights. Suggestions create drafts and never send anything automatically.

The page uses `ff.ui.p0312` and the new permissions ui.agentic.team, ui.agentic.project and ui.agentic.configure. Options default to on. The existing HR_PAY chain routes setting changes through HR to the Director. The database stores approved overrides. Recurring items are generated on access for the current date and designation. The shared outbox carries ui.agentic.moved, ui.agentic.help and ui.agentic.closed.

The two reference images were unavailable. The screenshots follow the written requirements and existing compact shell. Team membership uses project assignments. Day close groups by project and person with proof notes or file references. The calendar uses available due dates. New planning, site, drawing and procurement sources can supply richer quantities, costs, evidence and drafts. Chat distribution awaits 330.

## API

- GET `/api/v1/ui/agentic`
- GET `/api/v1/ui/agentic/summary`
- GET `/api/v1/ui/agentic/suggestions`
- POST `/api/v1/ui/agentic/suggestions/:id/draft`
- POST `/api/v1/ui/agentic/suggestions/:id/dismiss`
- POST `/api/v1/ui/agentic/:id/move`
- POST `/api/v1/ui/agentic/:id/act`
- POST `/api/v1/ui/agentic/day-close`
- POST `/api/v1/ui/agentic/templates`
- POST `/api/v1/ui/agentic/options`
- POST `/api/v1/ui/agentic/views`

## Database

The migration pair is `migrations/20261220050100_ui_agentic.up.sql` and `migrations/20261220050100_ui_agentic.down.sql`. The up script installs the change. The down script reverses it. Both are tracked in `docs/erp/DB_CHANGES.md`.

Each table includes id, company_id, created_at, created_by, updated_at, updated_by, deleted_at and version. The additional columns follow.

- `ui_agentic_changes` — code, enabled

- `ui_agentic_closes` — project_id, user_id, work_day, details

- `ui_agentic_dismissals` — user_id, suggestion, reason

- `ui_agentic_history` — item_id, action, remark, details

- `ui_agentic_links` — item_id, cause_id

- `ui_agentic_state` — item_id, details

- `ui_agentic_templates` — designation, project_id, title, frequency, starts

- `ui_agentic_views` — user_id, settings

- `ui_options` — code, enabled

## Files

- `src/server/modules/ui/agentic.js` — Registers sources, composes rows, enforces transitions and handles templates, options and closes.

- `src/server/modules/ui/index.js` — Registers tables and mounts the board.

- `src/server/app.js` — Installs the option approval resolver.

- `docs/erp/PERMISSION_BASELINE.json` — Defines management and Director grants.

- `src/client/modules/ui/WorkBoard.jsx` — Implements filters, list, board, workload, calendar, suggestions, actions and day close.

- `src/client/modules/ui/PersonalWork.jsx` — Loads the selected scope and refreshes after sync.

- `src/client/modules/ui/personal.css` — Adapts the shared work rows and phone action sheet.

- `src/client/modules/ui/personalLabels.js` — Adds work management labels.

- `src/client/platform/files/upload.js` — Sends offline close records under the original actor and request key.

- `src/client/platform/workdesk/RecordFiles.jsx` — Keeps queued closes out of file and photo lists.

- `e2e/personal-fixture.js` — Isolates personal workflows and authentication per test.

- `e2e/two-projects-fixture.js` — Allows test servers to opt into the full demo seed.

- `e2e/cls-page-helpers.js` — Shares viewport, overflow and target-size checks.

- `e2e/agentic.spec.js` — Checks list, board, detail and offline synchronization.

- `tests/agentic.test.js` — Checks scopes, actions, repeat requests, draft creation, recurrence and Director approval.

## Verification

- Migration, rollback and repeatability checks passed. The database verified 47 migration checksums, 108 tables, foreign keys and the company audit chain. The second demo seed wrote zero rows.
- The permission audit passed with 30 roles and 80 permissions. All 59 foundation tests passed.
- Lint, type checking, production build, bundle budget and the full-stack API smoke walk passed.
- The first shared test run reached the login rate limit. Isolated personal test databases resolved the conflict without changing application limits. The final npm test run passed all 144 unit tests and all 237 browser tests, including app-frame and agentic, with no skips.
- All 126 route checks passed. The new pages were tested at 360, 390, 768 and 1280 pixels, including enlarged text and 44-pixel touch targets. Offline day close synchronized once on each browser profile.

## Screenshots

[board-1280](fresh-ui/051C/board-1280.png)

[board-360](fresh-ui/051C/board-360.png)

[board-390](fresh-ui/051C/board-390.png)

[board-768](fresh-ui/051C/board-768.png)

[by-person-1280](fresh-ui/051C/by-person-1280.png)

[by-person-360](fresh-ui/051C/by-person-360.png)

[by-person-390](fresh-ui/051C/by-person-390.png)

[by-person-768](fresh-ui/051C/by-person-768.png)

[calendar-1280](fresh-ui/051C/calendar-1280.png)

[calendar-360](fresh-ui/051C/calendar-360.png)

[calendar-390](fresh-ui/051C/calendar-390.png)

[calendar-768](fresh-ui/051C/calendar-768.png)

[detail-1280](fresh-ui/051C/detail-1280.png)

[detail-360](fresh-ui/051C/detail-360.png)

[detail-390](fresh-ui/051C/detail-390.png)

[detail-768](fresh-ui/051C/detail-768.png)

[list-1280](fresh-ui/051C/list-1280.png)

[list-360](fresh-ui/051C/list-360.png)

[list-390](fresh-ui/051C/list-390.png)

[list-768](fresh-ui/051C/list-768.png)

Visual approval: pending with the owner
