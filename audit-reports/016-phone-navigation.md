# 016 · Phone navigation and per-user favourites

## Server

- Migration `20261219010000_ui_favourites` adds the favourites table and user index. The matching down migration removes this addition.
- `ui_favourites` holds one ordered list of page paths per company and user. The API filters results using the permitted pages of the active project and records changes in the audit log.
- GET `/api/v1/ui/navigation` adds the role's bottomBar and compactBar slots. If the user lacks scanner access the third slot stays available for Chat.
- GET `/api/v1/ui/favourites` returns visible starred paths and whether the person has saved a selection.
- POST `/api/v1/ui/favourites` adds a permitted page with an idempotency key. Repeated adds leave one copy.
- PUT `/api/v1/ui/favourites` saves a validated ordered list of permitted paths.
- DELETE `/api/v1/ui/favourites` removes one path from the list.
- GET `/api/v1/ui/device-settings` reads the existing personal settings. PATCH `/api/v1/ui/preferences` still saves text size and density.

The routes use the existing navigation flag `ff.ui.p0307`, access check `ui.home.view` and registry permissions. Scan requires the files flag and attachment permission. The repository has no `ff.field.p16603` flag.

The server tests in ui-navigation.test.js passed for a site engineer and an accounts user. They covered both slot orders, the disabled scanner, changes to favourites, account isolation, text size, repeated adds, invalid input (422), denied pages (403) and audit counts. The migration checks in foundation-start.test.js now expect 15 migrations. The permission audit script checks the new routes. DB_CHANGES.md and CLS_FULLSTACK_STATUS.md document the migration and API inventory.

## Phone screens

- AppShell.jsx preserves the owner's five compact slots by default. On a phone with scan access, choose **More → Settings and text size → Center Scan on phone** to use the F2 layout. This preference stays in the current browser for that account. Switch it off to restore the larger central Chat button, My Day and the camera in the toolbar.
- ShellParts.jsx renders the server slots, Chat badge, menu search, starred chips, counted groups and footer. The menu opens from either end of the screen and returns focus when closed.
- shell.css gives the alternative layout a 76 px bar plus the safe area, a 56 px camera and extra clearance for the last card and message field. Menu links are at least 52 px high on phones.
- useNavigation.js reads and updates the signed-in person's favourites and imports permitted browser choices if no list has been saved.
- LaunchpadPage.jsx distinguishes My work and My Day on the Home shortcuts.
- ScanPhotoSheet.jsx links to the separate scanner page.
- usePreferences.js reads the phone settings endpoint below 768 px.
- labels.js supplies Telugu labels for the controls.
- app-frame.spec.js checks both bars, menu search, saved stars after reload, Back and Escape, touch targets, enlarged text, scanner navigation and composer clearance. It checks the unread badge using the isolated sample shell. The signed-in count comes from scoped server receipts. There is no live chat delivery worker yet.

The F2 and F3 reference pictures show different demo content. The app displays each user's actual available projects and pages. The signed-in menu covers the screen. The bottom bar stays hidden at 768 and 1280 px. The desktop and tablet images below show the shared sheet.

## Visual review

I compared all 31 shell captures against prompt 015. Menu and Scan changed at 360, 390, 768 and 1280 px. The menu now shows the permitted favourites as chips and the sheet links to the scanner page. Home at 360 and Chat at 1280 had only narrow edge rendering differences. The other 21 images were identical. The visual spec writes images directly and has no Playwright snapshot assertions to update. The signed-in screenshots below are separate from the earlier captures.

The first browser run had one timeout while the mobile sample menu was opening during a source edit. The focused run and the full rerun tested the finished code. The server uses an in-memory database for these tests. Delivery to external services is disabled.

The independent route check passed 54 tests.


## Verification

- The migration check passed all 58 tests. Database checks, schema lint and the permission audit passed. The second demo seed wrote zero rows.
- Lint, type checking and production build passed.
- The full test run passed 88 unit and integration tests and 129 browser tests. The focused run passed 21 browser tests.
- Phone checks use resized Chromium windows. Physical touch and native screen reader speech still need device testing.

## Screenshots

- [phone-chat-360](fresh-ui/step-02-frame/phone-chat-360.png)
- [phone-chat-390](fresh-ui/step-02-frame/phone-chat-390.png)
- [phone-home-360](fresh-ui/step-02-frame/phone-home-360.png)
- [phone-home-390](fresh-ui/step-02-frame/phone-home-390.png)
- [phone-menu-360](fresh-ui/step-02-frame/phone-menu-360.png)
- [phone-menu-390](fresh-ui/step-02-frame/phone-menu-390.png)
- [phone-search-360](fresh-ui/step-02-frame/phone-search-360.png)
- [phone-search-390](fresh-ui/step-02-frame/phone-search-390.png)
- [phone-settings-360](fresh-ui/step-02-frame/phone-settings-360.png)
- [phone-settings-390](fresh-ui/step-02-frame/phone-settings-390.png)
- [phone-sheet-1280](fresh-ui/step-02-frame/phone-sheet-1280.png)
- [phone-sheet-360](fresh-ui/step-02-frame/phone-sheet-360.png)
- [phone-sheet-390](fresh-ui/step-02-frame/phone-sheet-390.png)
- [phone-sheet-768](fresh-ui/step-02-frame/phone-sheet-768.png)
- [phone-stars-360](fresh-ui/step-02-frame/phone-stars-360.png)
- [phone-stars-390](fresh-ui/step-02-frame/phone-stars-390.png)

Visual approval: approved by the owner for the queued tasks
