# 030 · Account and directory pages

## Back end

| Change | Result |
| --- | --- |
| `migrations/20261219120000_iam_profiles.up.sql` | Adds `iam_profiles` with a unique user reference, company index, display name, contact phone and email, standard ID, audit, soft delete and version columns. |
| `migrations/20261219120000_iam_profiles.down.sql` | Removes just the profile preferences. Export them before rollback. |
| `GET /api/v1/iam/account?view=welcome` | Returns the signed-in person's display name, designation and permitted projects. |
| `GET /api/v1/iam/account?view=profile` | Reads the current profile with version. Defaults to the seeded identity on first use. |
| `POST /api/v1/iam/profile` | Saves only the caller’s preferences. Requires an idempotency key, validates fields and version, and audits changed field names without recording contact values. Stale or duplicate submissions return 409. |
| `GET /api/v1/iam/account?view=security` | Shows personal authenticator state, the current device's PIN status and password minimum. No credentials are returned. |
| `GET /api/v1/iam/account?view=sessions` | Lists the caller’s unexpired sessions and current and trusted indicators. Session IDs remain private. |
| `GET /api/v1/iam/home?view=users` | Reuses the project account observations and dashboard filters from 029. |
| `GET /api/v1/iam/roles` | Groups current role assignments by project and counts distinct active users including company assignments. |

All these reads accept `projectId`. Personal pages check `iam.session.view`, Users checks `iam.user.view`, and Roles checks `iam.role.view`. All six navigation entries already use `ff.iam.p0203`. No new permission or flag was required.

Security continues to use the established account flows for authenticator setup and confirmation, backup codes, device PIN and password changes. My Sessions keeps the existing logout action. Their POST endpoints are `/api/v1/auth/totp/setup`, `/auth/totp/confirm`, `/auth/backup-codes`, `/auth/pin/set`, `/auth/password` and `/auth/logout` under the same API prefix. The IAM module already registers these handlers and aliases.

The existing Users and Roles screens are read-only directories. The brief provides no new grant, role modification or approval rules. Current access requests retain their existing approval protocol. Profile preferences never change sign-in or recovery credentials. Previous browser-only profile drafts are not imported automatically.

## Implementation

| File | Change |
| --- | --- |
| `src/server/modules/iam/account.js` | Checks company, permission, feature flag and project, queries personal data and roles, and validates profile saves. |
| `src/server/modules/iam/routes.js` | Registers three protected routes. |
| `src/server/modules/iam/service.js` | Uses the existing authentication service and transaction for account reads and profile writes. |
| `src/server/modules/registry.js` | Registers the profile table. |
| `docs/erp/DB_CHANGES.md` | Records migration and rollback. |
| `docs/erp/CLS_FULLSTACK_STATUS.md` | Updates counts and endpoint inventory. |
| `src/client/modules/iam/pages/AccountPage.jsx` | Displays six server-backed pages with loading, error recovery, empty results and record details. |
| `src/client/modules/iam/pages/account.css` | Uses shared spacing, colors and touch controls for forms, settings and directory details. |
| `src/client/modules/iam/index.js` | Aligns account permissions and flags with the navigation registry. |
| `src/client/modules/iam/strings.js` | Adds Telugu account, security, session and role labels. |
| `src/client/platform/shell/AppShell.jsx` | Makes the account flag available to permitted non-administrators. |
| `src/client/platform/shell/useNavigation.js` | Supports view parameters using the existing cancellable read hook. |
| `src/client/platform/workdesk/AdminPage.jsx` | Routes signed-in users to the new pages and removes the local-only profile editor. |
| `tests/iam-routes.test.js` | Covers field contracts, 403 responses, malformed scope, disabled flag, replay, audit and recovery isolation. |
| `tests/foundation-auth.test.js` | Exercises the correct paths and methods for all new protected handlers. |
| `tests/foundation-start.test.js` | Checks migration and health counts. |
| `e2e/iam-pages.spec.js` | Uses real isolated servers and checks save, reload, directory search, project and access restrictions at each size. |

## 360 px before review and changes

The original six screens fit the viewport with no undersized controls detected. The main problems were content and interaction. All pages now use shared work-desk panels, headings and controls. Lists use the shared row and status components.

| Page | Pattern | Before review and change | 360 px | 1280 px |
| --- | --- | --- | --- | --- |
| Welcome | Record | An undifferentiated grid repeated Welcome. Groups now separate project, account and administration links. | [Phone](fresh-ui/030/welcome-360.png) | [Desktop](fresh-ui/030/welcome-1280.png) |
| My Profile | Form | Contacts were blank and saves were local. The form loads current values and confirms server saves. | [Phone](fresh-ui/030/profile-360.png) | [Desktop](fresh-ui/030/profile-1280.png) |
| Security & MFA | Settings | A searchable sample list separated actions from their state. Each setting now shows its state and action together. | [Phone](fresh-ui/030/security-360.png) | [Desktop](fresh-ui/030/security-1280.png) |
| My Sessions | List | A single placeholder hid session lifetime. Current and other active sessions show start and expiry in IST. | [Phone](fresh-ui/030/sessions-360.png) | [Desktop](fresh-ui/030/sessions-1280.png) |
| Users | List | Dates, MFA and account codes competed on one line. The details separate these facts and preserve scoped links. | [Phone](fresh-ui/030/users-360.png) | [Desktop](fresh-ui/030/users-1280.png) |
| Roles | List | Generic demo labels gave no project context. The list groups assignments and shows member counts. | [Phone](fresh-ui/030/roles-360.png) | [Desktop](fresh-ui/030/roles-1280.png) |

## Checks

- Three IAM route tests passed. All 59 foundation migration tests passed. The permission audit covered 18 IAM routes, 30 roles and 63 permissions.
- Database lint and integrity checks passed for 66 tables and 27 migrations. An isolated demo seed wrote 1,769 rows including audit, then zero on replay.
- Lint, type checking, production build, bundle budget and whitespace checks passed.
- All three focused Playwright projects passed across 360, 390, 768 and 1280 px. The repository's everySize and review helpers checked XL and regular text, overflow, console errors and 44 px controls. All 24 screenshots are in [030](fresh-ui/030/).
- The full run passed 104 unit and integration tests, 159 browser tests and all 75 route checks.

Visual approval: approved by the owner
