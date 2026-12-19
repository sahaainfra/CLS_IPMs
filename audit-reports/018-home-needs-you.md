# 018 · Home and Needs you today

## Server

- No additional migration, flag or permission is needed for 018. The new handler uses `ui.home.view` and the existing navigation and Home flags.
- GET `/api/v1/ui/home/needs-you` returns open work ordered by descending due date, the four available totals, permitted projects, KPI tiles and completed approvals for the existing inbox.
- GET `/api/v1/ui/launchpad` returns the permitted module destinations, icons and open and late counts for the selected projects. The shared Home service is the only implemented module Home provider in this checkout. The launchpad uses its per-module aggregates and the navigation registry. Each new business module must contribute work or a dedicated provider before its wider operational totals are available.
- GET `/api/v1/ui/home` keeps the complete My Work view. Spend is null with the reason **Comes with Procurement** until the order and hire bill sources exist.
- `core/files/service.js` and `ui/home.js` count the uploader's unlinked images plus linked photos flagged by existing timestamp or GPS checks. This is the current definition of waiting for review. No separate review workflow exists.
- `ui/routes.js` scopes the new handler and feed to the signed-in user and chosen projects. `CLS_FULLSTACK_STATUS.md` records the route inventory.
- `tests/foundation-home.test.js` verifies project totals, access denial, mismatch flags, the waiting approval and its return to the maker. The foundation request stands in for the future Step 12 budget examples.

## Screens

- `useModuleHome.js` loads the personal feed and launchpad together and refreshes them after file sync. My Work still uses the complete feed.
- `LaunchpadPage.jsx` combines open approvals, returned documents, tasks, photos and alerts. On phones it displays four rows, See all and up to eight shortcuts. Stars come first, followed by other modules ranked by visit count on this device and then permitted destinations in menu order. The All button uses the actual permitted count. Desktop shows the modules and counts next to the work list.
- **More on home** below the cards retains the original approval inbox, Files and photos and Revisions when permitted. Quick open still has Edit. Welcome and starred pages are still available in the account controls.
- `HomeWidgets.jsx` displays the spend explanation directly. `shell.css` keeps late numbers red and expands Edit and All to at least 44 px. `labels.js` adds Telugu text.
- `RecordFiles.jsx` shares queue controls with Home. `AppShell.jsx` scopes the outbox to this account and project, remembers shortcut visits and preserves the approved navigation. `workFilters.js` handles an explicit all-projects link.
- `e2e/home.spec.js` and `frame-review.js` check the seeded work, project switching, record links, XL text, control sizes, the offline banner and reconnection. The colour and foundation Home tests now observe the personal feed request.

## Visual review

On the running development server the project manager saw two open items, including REQ-LVR-A-001. Selecting that row opened the correct approval protocol. The screenshots include this view, the two-project task list, the selected project, a queued photo and the outbox. The offline test saved an image with networking disabled and verified the unlinked item after reconnecting. This checks queuing in an open session. A cold start without a connection still requires a server session.

I compared the 31 shell images with 017. Home changed at all four widths. At 768 px the menu and scan sheet showed the updated Home behind them. At 1280 px the menu, project view, scan sheet and search also differed in the visible card or background styling. The other 21 captures matched. The spec writes PNGs directly. There were no Playwright snapshot baselines to update. The first review found small Edit and All controls. Both now meet the 44 px check. The test switches accounts from a blank page so the previous page cannot request data during session replacement.

The independent route check passed 60 tests.


## Verification

- The migration check passed all 59 tests. Database checks, schema lint and the permission audit passed. The second demo seed wrote zero rows.
- Lint, type checking and production build passed.
- The combined 017 and 018 test run passed 91 unit and integration tests and 135 browser tests. The focused run passed 27 browser tests.
- Phone checks use resized Chromium windows. Physical touch and native screen reader speech still need device testing.

## Offline return verification

When a user returns from a receipt to Home or My Work without a connection, the app displays an offline notice and keeps the current project’s photo queue available. Work and notifications refresh automatically after reconnecting. This applies to an open signed-in session. Starting the app from scratch still requires a connection.

The follow-up browser test saves a delivery photo offline, opens its outbox from Home and checks the saved metadata on the server after reconnecting. The photo must belong to GRN-101 in LVR-A and have purpose GRN. All 39 affected browser checks passed across 360, 390, 768 and 1280 px. Database checks, permission audit, lint, type checking, production build and the full-stack smoke test passed.

## Screenshots

- [today-approval-1280](fresh-ui/step-02-frame/today-approval-1280.png)
- [today-approval-360](fresh-ui/step-02-frame/today-approval-360.png)
- [today-approval-390](fresh-ui/step-02-frame/today-approval-390.png)
- [today-approval-768](fresh-ui/step-02-frame/today-approval-768.png)
- [today-home-1280](fresh-ui/step-02-frame/today-home-1280.png)
- [today-home-360](fresh-ui/step-02-frame/today-home-360.png)
- [today-home-390](fresh-ui/step-02-frame/today-home-390.png)
- [today-home-768](fresh-ui/step-02-frame/today-home-768.png)
- [today-offline-1280](fresh-ui/step-02-frame/today-offline-1280.png)
- [today-offline-360](fresh-ui/step-02-frame/today-offline-360.png)
- [today-offline-390](fresh-ui/step-02-frame/today-offline-390.png)
- [today-offline-768](fresh-ui/step-02-frame/today-offline-768.png)
- [today-offline-return-1280](fresh-ui/step-02-frame/today-offline-return-1280.png)
- [today-offline-return-360](fresh-ui/step-02-frame/today-offline-return-360.png)
- [today-offline-return-390](fresh-ui/step-02-frame/today-offline-return-390.png)
- [today-offline-return-768](fresh-ui/step-02-frame/today-offline-return-768.png)
- [today-outbox-1280](fresh-ui/step-02-frame/today-outbox-1280.png)
- [today-outbox-360](fresh-ui/step-02-frame/today-outbox-360.png)
- [today-outbox-390](fresh-ui/step-02-frame/today-outbox-390.png)
- [today-outbox-768](fresh-ui/step-02-frame/today-outbox-768.png)
- [today-project-1280](fresh-ui/step-02-frame/today-project-1280.png)
- [today-project-360](fresh-ui/step-02-frame/today-project-360.png)
- [today-project-390](fresh-ui/step-02-frame/today-project-390.png)
- [today-project-768](fresh-ui/step-02-frame/today-project-768.png)

Visual approval: covered by the owner’s standing approval for queued tasks
