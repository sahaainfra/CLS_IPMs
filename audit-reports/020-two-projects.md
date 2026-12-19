# 020 · Two example projects

## Server

- `proj_projects` stores a stable company-scoped code, issued number, name, client, location, scope, integer paise, dates and completion percentage.
- `proj_wbs` holds five validated top-level codes and their issued WBS numbers.
- `proj_sites` holds one site per example project.
- `proj_stores` ties each store to its site within the same company and project.
- `20261219040000_proj_projects.up.sql` adds the four tables, foreign keys and lookup indexes.
- `20261219040000_proj_projects.down.sql` removes the new tables in dependency order.
- `GET /api/v1/proj/projects` returns authorized projects, WBS, sites and stores. It accepts a project code or all. Existing project view and navigation controls apply. Creation stays internal to the service for this demo-only step.
- The existing identity and UI context endpoints now read project names from the project table. Existing file checks use that same table for project references.

The development database issued PRJ-0001 and PRJ-0002, plus WBS-0001 through WBS-0005. The first upgrade wrote 96 rows including audit and numbering operations. The immediate repeat and later runs each wrote zero. Fresh-database tests checked the audit chain, number issues, site and store counts, existing task examples, disabled seeding, staging and production refusal, validation and permission denials. All 29 accounts with 41 assignments signed in using the configured test password. The three roles requiring MFA completed their normal second step using an in-process test delivery callback. No messages were sent externally.

## Project examples

| Project | Place | Value | Progress | Top levels | Store |
| --- | --- | ---: | ---: | --- | --- |
| Lakeview Residency · LVR-A | Hyderabad | ₹148 Cr | 62% | Tower A, Tower B | Tower B store |
| NH-44 Bridge Package · NH44-B | Kurnool | ₹86 Cr | 38% | Foundations, Piers, Deck | Bridge store |

The earlier examples supplied month ranges. I used the first and last days of those months, 1 March 2025 through 30 September 2027 and 1 June 2025 through 31 December 2027. I used fictional clients Lakeview Housing LLP and Kurnool Highway Development Ltd. Sravani T has both project and WBS setup permissions, so the creation audits record her demo account. Older database snapshots remain untouched and are no longer used for project lookup.

## Implementation

- `src/server/modules/proj/index.js` creates the hierarchy in one transaction, checks permissions and values, and issues numbers and audit entries. Codes make retries repeatable.
- `src/server/modules/registry.js` registers the project service and tables.
- `src/server/modules/core/demo.js` supplies project identities from the project table.
- `src/server/modules/core/files/access.js` looks up the same project codes for attachments.
- `scripts/permission-audit.mjs` checks the new read route and its existing permission.
- `seeds/demo/catalog.js` shares non-secret project examples, assignments, titles and the existing task lists with the standalone previews.
- `seeds/demo/two-projects.js` seeds the company, flags, identities, numbering and project hierarchies. The extension list is empty for future modules.
- `seeds/demo/users.js` provisions the shared roster through IAM.
- `seeds/demo/index.js` calls the guarded seed and retains the existing task, workflow, revision, home and camera examples.
- `e2e/two-projects-fixture.js` runs the same seed in a test database.
- `tests/demo-two-projects.test.js` verifies database replay, scope, sign-in and authorization.
- `tests/foundation-start.test.js` checks the updated migration and audit counts.
- `AppShell.jsx` reads project cards from the server for signed-in users.
- `iam/records.js` aligns the local preview of roles, assignments, org chart and login history with demo identities.
- `hr/people.js` uses assigned designations for named demo staff. The remaining synthetic workforce stays in the earlier local HR preview.
- `hr/catalog.js` uses Harish M as the new site engineer so Naveen K retains his accounts designation.
- The Core, HR, IAM and UI `homeConfig.js` files and the print `reports.test.js` import the browser-safe catalog separately from database code.
- `e2e/two-projects.spec.js` checks both projects for Sravani T, Lakeview for Kiran J and NH-44 for Prasad N. It also exercises keyboard focus, touch targets, XL text and roster previews.
- `DB_CHANGES.md` records the migration. `CLS_FULLSTACK_STATUS.md` lists the updated route and table inventory.
- `WorkList.jsx` omits the owner separator when a task has no owner. The first visual review caught an undefined label on My Team.
- `e2e/numbering.spec.js` leaves the previous page before switching accounts. It uses a master data steward who is independent of the authenticator enrollment test.

## Browser verification

The route check passed all 72 tests. The first combined run caught a session switch and an account shared with an MFA enrollment test. The revised tests use independent accounts and the complete rerun passed. The project tests use the real API and verify that each card matches its response. They check keyboard focus, normal and XL widths, 44 px controls and browser errors. The gallery distinguishes both-project and single-project views from the existing standalone IAM and HR previews. The report accompanies the direct update to main.

I compared all 31 shell images with Prompt 019. The 24 matching images include all phone and tablet views. The seven changed desktop captures are Chat, Home, Projects, Record, Scan, Search and Workdesk. The sidebar now identifies Ravi S as Director. The pictures also show minor rendering differences around the card text or toolbar. The shell test writes PNGs directly and has no Playwright snapshot baselines to update. I included the seven desktop differences alongside 44 captures of the project and roster views. The phone navigation and plain product name remain unchanged.


## Verification

- The migration check passed all 59 tests. Database checks, schema lint and the permission audit passed. The second demo seed wrote zero rows.
- Lint, type checking and production build passed.
- The 020 test run passed 92 unit and integration tests and 147 browser tests. The focused run passed 30 browser tests.
- Phone checks use resized Chromium windows. Physical touch and native screen reader speech still need device testing.

## Screenshots

- [twoprojects-LVR-A-1280](fresh-ui/step-02-frame/twoprojects-LVR-A-1280.png)
- [twoprojects-LVR-A-360](fresh-ui/step-02-frame/twoprojects-LVR-A-360.png)
- [twoprojects-LVR-A-390](fresh-ui/step-02-frame/twoprojects-LVR-A-390.png)
- [twoprojects-LVR-A-768](fresh-ui/step-02-frame/twoprojects-LVR-A-768.png)
- [twoprojects-NH44-B-1280](fresh-ui/step-02-frame/twoprojects-NH44-B-1280.png)
- [twoprojects-NH44-B-360](fresh-ui/step-02-frame/twoprojects-NH44-B-360.png)
- [twoprojects-NH44-B-390](fresh-ui/step-02-frame/twoprojects-NH44-B-390.png)
- [twoprojects-NH44-B-768](fresh-ui/step-02-frame/twoprojects-NH44-B-768.png)
- [twoprojects-all-1280](fresh-ui/step-02-frame/twoprojects-all-1280.png)
- [twoprojects-all-360](fresh-ui/step-02-frame/twoprojects-all-360.png)
- [twoprojects-all-390](fresh-ui/step-02-frame/twoprojects-all-390.png)
- [twoprojects-all-768](fresh-ui/step-02-frame/twoprojects-all-768.png)
- [twoprojects-effective-access-1280](fresh-ui/step-02-frame/twoprojects-effective-access-1280.png)
- [twoprojects-effective-access-360](fresh-ui/step-02-frame/twoprojects-effective-access-360.png)
- [twoprojects-effective-access-390](fresh-ui/step-02-frame/twoprojects-effective-access-390.png)
- [twoprojects-effective-access-768](fresh-ui/step-02-frame/twoprojects-effective-access-768.png)
- [twoprojects-employees-1280](fresh-ui/step-02-frame/twoprojects-employees-1280.png)
- [twoprojects-employees-360](fresh-ui/step-02-frame/twoprojects-employees-360.png)
- [twoprojects-employees-390](fresh-ui/step-02-frame/twoprojects-employees-390.png)
- [twoprojects-employees-768](fresh-ui/step-02-frame/twoprojects-employees-768.png)
- [twoprojects-home-1280](fresh-ui/step-02-frame/twoprojects-home-1280.png)
- [twoprojects-home-360](fresh-ui/step-02-frame/twoprojects-home-360.png)
- [twoprojects-home-390](fresh-ui/step-02-frame/twoprojects-home-390.png)
- [twoprojects-home-768](fresh-ui/step-02-frame/twoprojects-home-768.png)
- [twoprojects-login-history-1280](fresh-ui/step-02-frame/twoprojects-login-history-1280.png)
- [twoprojects-login-history-360](fresh-ui/step-02-frame/twoprojects-login-history-360.png)
- [twoprojects-login-history-390](fresh-ui/step-02-frame/twoprojects-login-history-390.png)
- [twoprojects-login-history-768](fresh-ui/step-02-frame/twoprojects-login-history-768.png)
- [twoprojects-my-team-1280](fresh-ui/step-02-frame/twoprojects-my-team-1280.png)
- [twoprojects-my-team-360](fresh-ui/step-02-frame/twoprojects-my-team-360.png)
- [twoprojects-my-team-390](fresh-ui/step-02-frame/twoprojects-my-team-390.png)
- [twoprojects-my-team-768](fresh-ui/step-02-frame/twoprojects-my-team-768.png)
- [twoprojects-org-chart-1280](fresh-ui/step-02-frame/twoprojects-org-chart-1280.png)
- [twoprojects-org-chart-360](fresh-ui/step-02-frame/twoprojects-org-chart-360.png)
- [twoprojects-org-chart-390](fresh-ui/step-02-frame/twoprojects-org-chart-390.png)
- [twoprojects-org-chart-768](fresh-ui/step-02-frame/twoprojects-org-chart-768.png)
- [twoprojects-roles-1280](fresh-ui/step-02-frame/twoprojects-roles-1280.png)
- [twoprojects-roles-360](fresh-ui/step-02-frame/twoprojects-roles-360.png)
- [twoprojects-roles-390](fresh-ui/step-02-frame/twoprojects-roles-390.png)
- [twoprojects-roles-768](fresh-ui/step-02-frame/twoprojects-roles-768.png)
- [twoprojects-shell-chat-1280](fresh-ui/step-02-frame/twoprojects-shell-chat-1280.png)
- [twoprojects-shell-home-1280](fresh-ui/step-02-frame/twoprojects-shell-home-1280.png)
- [twoprojects-shell-projects-1280](fresh-ui/step-02-frame/twoprojects-shell-projects-1280.png)
- [twoprojects-shell-record-1280](fresh-ui/step-02-frame/twoprojects-shell-record-1280.png)
- [twoprojects-shell-scan-1280](fresh-ui/step-02-frame/twoprojects-shell-scan-1280.png)
- [twoprojects-shell-search-1280](fresh-ui/step-02-frame/twoprojects-shell-search-1280.png)
- [twoprojects-shell-workdesk-1280](fresh-ui/step-02-frame/twoprojects-shell-workdesk-1280.png)
- [twoprojects-users-1280](fresh-ui/step-02-frame/twoprojects-users-1280.png)
- [twoprojects-users-360](fresh-ui/step-02-frame/twoprojects-users-360.png)
- [twoprojects-users-390](fresh-ui/step-02-frame/twoprojects-users-390.png)
- [twoprojects-users-768](fresh-ui/step-02-frame/twoprojects-users-768.png)

Visual approval: pending with the owner
