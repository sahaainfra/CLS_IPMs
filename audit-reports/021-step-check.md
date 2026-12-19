# 021 · Step 2 app frame verification

## Server verification

No tables, migrations, routes, flags or permissions changed. The production client ran against Express and a fresh SQLite database with ERP_DEMO_SEED=true. All 19 migrations applied. The first seed wrote 855 rows including audit entries and the second wrote zero. Database lint checked 50 tables. The permission audit covered 30 roles and 53 permissions. The repository has no erp:schema-diff script.

| Server change | Existing migration | Route under /api/v1 | Test | Result |
| --- | --- | --- | --- | --- |
| Reused identity | iam_identity, iam_factors, iam_history | /auth/login, /auth/logout | Password, code, PIN, TOTP, backup and recovery | Passed, session invalidated |
| Reused frame | ui_navigation, ui_preferences, ui_favourites | /ui/navigation | Roles, settings and saved pages | Passed |
| Reused dashboard | ui_home | /ui/home/needs-you | Signed-in users and project scope | Passed |
| Reused project scope | proj_projects | /proj/projects | Lakeview and NH-44 access | Passed |
| Reused files | core_file_meta, core_capture_records, core_capture_purpose | /core/files, /core/record-files | Upload, link, download and audit | Passed |
| Reused media | msg_media | /msg/media | Photo, scan and project link | Passed |
| Reused approvals | wf_maker_role, wf_company_activation | /workflow/protocol | Send back with remark, cycle 2 and history | Passed |
| Reused revisions | core_revisions | /core/revisions/compare | Approved revisions 0 and 1 | Passed, difference 2,000,000 paise |
| Reused numbering | core_numbering | /core/numbering/preview | Steward preview and role denials | Passed, CEM-00020 |

The smoke walk signed in as Kiran J and Ravi S, read navigation and Needs you, attached a photo and signed out. The audit chain verified. The Step 1 and 2 requests used real API handlers. Test delivery stayed in process for login and recovery codes. The separate foundation workflow used a temporary estimate fixture.

## HTTP results

Each path starts at /api/v1. The 403 responses enforce project scope, record access, numbering and workflow permissions. Ravi's immediate OTP resend hit the cooldown (429), and his OTP verification succeeded. Navigation after sign-out returned 401 for both accounts.

| Method and path | Kiran J | Ravi S |
| --- | --- | --- |
| `POST /auth/login` | 200 | 200 |
| `GET /auth/me` | 200 | 200 |
| `GET /ui/navigation` | 200 | 200 |
| `GET /ui/home/needs-you` | 200 | 200 |
| `GET /ui/context-options` | 200 | 200 |
| `GET /ui/navigation/registry` | 200 | 200 |
| `GET /ui/home` | 200 | 200 |
| `GET /ui/launchpad` | 200 | 200 |
| `GET /ui/bell` | 200 | 200 |
| `GET /ui/preferences` | 200 | 200 |
| `GET /ui/device-settings` | 200 | 200 |
| `GET /ui/search?q=site` | 200 | 200 |
| `GET /ui/search/commands?q=home` | 200 | 200 |
| `GET /ui/favourites` | 200 | 200 |
| `GET /proj/projects` | 200 | 200 |
| `GET /core/photo-purposes` | 200 | 200 |
| `GET /core/photos?projectId=LVR-A` | 200 | 200 |
| `GET /core/files?projectId=LVR-A` | 200 | 200 |
| `GET /workflow/protocol/mine` | 200 | 200 |
| `GET /workflow/tasks` | 200 | 200 |
| `GET /ui/home?projectId=NH44-B` | 403 | 200 |
| `GET /core/numbering/preview?series=item%3ACEM` | 403 | 403 |
| `PUT /ui/context` | 200 | 200 |
| `PATCH /ui/preferences` | 200 | 200 |
| `PUT /ui/favourites` | 200 | 200 |
| `POST /ui/favourites` | 200 | 200 |
| `DELETE /ui/favourites` | 200 | 200 |
| `POST /core/files/uploads` | 200 | 200 |
| `PUT /core/files/uploads/:id` | 200 | 200 |
| `POST /core/files/uploads/:id/complete` | 200 | 200 |
| `GET /core/files/:id` | 200 | 200 |
| `GET /core/files/:id/download` | 200 | 200 |
| `POST /core/record-files` | 200 | 200 |
| `GET /core/record-files?entityType=core_projects&entityId=LVR-A` | 200 | 200 |
| `GET /core/audit/record?entityType=core_projects&entityId=LVR-A` | 200 | 200 |
| `POST /msg/media?projectId=LVR-A` | 200 | 200 |
| `GET /ui/qr/resolve?code=core_projects:LVR-A` | 200 | 200 |
| `POST /msg/media?projectId=LVR-A (scan)` | 200 | 200 |
| `GET /msg/media?projectId=LVR-A` | 200 | 200 |
| `DELETE /core/record-files/:linkId` | 200 | 200 |
| `GET /ui/qr/resolve?code=PROGRESS-101` | 200 | 403 |
| `POST /core/files` | 200 | 200 |
| `GET /core/record-files?entityType=site_progress&entityId=PROGRESS-101` | 200 | 403 |
| `GET /core/revisions?entityType=TEST_REVISION&entityKey=LVR-A` | 200 | 200 |
| `GET /core/revision-reasons?entityType=TEST_REVISION` | 200 | 200 |
| `GET /core/revisions/:id` | 200 | 200 |
| `GET /core/revisions/compare` | 200 | 200 |
| `POST /core/demo-revisions/LVR-A` | 403 | 403 |
| `GET /workflow/protocol?docType=TEST_DOC&docId=LVR-A-001` | 200 | 200 |
| `GET /workflow/instances/:id` | 200 | 200 |
| `GET /workflow/protocol/signoff?docType=TEST_DOC&docId=LVR-A-001` | 200 | 200 |
| `POST /workflow/instances/:id/resubmit` | 403 | 403 |
| `POST /workflow/instances/:id/withdraw` | 403 | 403 |
| `POST /workflow/tasks/:id/act` | 403 | 403 |
| `POST /core/demo-revisions/:projectId/:id/submit` | 403 | 403 |
| `POST /core/demo-revisions/:projectId/:id/cancel` | 403 | 403 |
| `POST /auth/otp/send` | 200 | 429 |
| `POST /auth/otp/verify` | 200 | 200 |
| `POST /auth/totp/setup` | 200 | 200 |
| `POST /auth/totp/confirm` | 200 | 200 |
| `POST /auth/backup-codes` | 200 | 200 |
| `POST /auth/pin/set` | 200 | 200 |
| `POST /auth/logout` | 200 | 200 |
| `GET /ui/navigation (after logout)` | 401 | 401 |
| `POST /auth/pin/verify` | 200 | 200 |
| `POST /auth/password` | 200 | 200 |
| `POST /auth/forgot` | 200 | 200 |
| `POST /auth/reset` | 200 | 200 |

## Role checks

Development, test and CLS passed all nine flag checks for ff.core.p0103, ff.iam.p0203, ff.ui.p0307, ff.hr.p0701, ff.workflow.protocol, ff.core.revisions, ff.core.files, ff.core.numbering, ff.ui.home.

| Role | Menu groups excluding pinned links | Scan and photo destinations |
| --- | --- | --- |
| Site engineer | My Work, Projects, Site, Engineering, Quality, HSE, Procurement, Reports, Account | Gate entry (security), Inspection, Site progress or incident |
| Store keeper | My Work, Procurement, Stores, Reports, Account | Material receipt (GRN) |
| Owner (Director) | My Work, Projects, Engineering, Quality, HSE, Business Development, Reports, Administration, Account | ID proof, Gate entry (security), Inspection, Site progress or incident |

All three roles retained Home, My Work, Chat, My Day and More in the approved compact bar. The camera shortcut stays in the header. My Day records attendance on the current device.

## Files changed

- `scripts/fullstack_smoke.mjs` runs the two-user walk before the foundation checks.
- `scripts/frame-smoke.mjs` verifies HTTP results for both users and prints the matrix.
- `scripts/frame-review.mjs` exercises three roles against the built app and saves review images.
- `package.json` exposes erp:frame-review and erp:bundle-budget.
- `src/client/platform/shell/bundle-budget.js` accepts a build directory on the command line.
- `vite.config.js` splits React, icons and scanning libraries into separate files.
- `docs/erp/CLS_FULLSTACK_STATUS.md` links this verification.
- `audit-reports/021-step-check.md` records the run and links each new capture below.

## Screen comparison

Compared the 390 and 1280 px app with F1–F5. The following differences preserve the approved design and show real data.

- F1 desktop shows the text-only CLS Infra ERP brand. Dashboard counts come from the signed-in account. Both users had zero open items. Spend reflects available records.
- F2 phone has the larger Chat button in the center and My Day beside it. Scan is at the top. Quick open uses the current shortcuts. The online run had no queued offline work.
- F3 shows the compact searchable menu, starred shortcuts and role-specific groups.
- F4 offers permitted capture destinations. The example's six destinations are not available to every role.
- F5 uses Lakeview project members and a test truck photo with location and a project link. Text and voice delivery remain local demonstrations.

No screen code changed. All 31 shell images matched the previous run pixel for pixel. No snapshots were updated. Screenshots are attached to the report for the direct main update.

## Additional checks

- Route check passed 72 tests. Shell visual passed 3 tests. The focused run included all eight requested suites and compact layout.
- Production review passed at 360, 390, 768 and 1280 px, including dark XL, overflow, 44 px targets and keyboard focus checks. No console or HTTP errors occurred during that review.
- The original entry file exceeded the 500,000-byte JavaScript file limit. After splitting, the entry was 294,221 bytes, React 424,880, scanner 408,846, icons 23,356 and runtime 590. All passed the unchanged limit.
- To repeat the production review, run npm run build, npm run erp:bundle-budget and npm run erp:frame-review.


## Verification

- The migration check passed all 59 tests. Database checks, schema lint and the permission audit passed. The second demo seed wrote zero rows.
- Lint, type checking and production build passed.
- The 021 test run passed 92 unit and integration tests and 147 browser tests. The focused run passed 60 browser tests.
- Phone checks use resized Chromium windows. Physical touch and native screen reader speech still need device testing.

## Screenshots

- [check-DIR-chat-1280](fresh-ui/step-02-frame/check-DIR-chat-1280.png)
- [check-DIR-chat-360](fresh-ui/step-02-frame/check-DIR-chat-360.png)
- [check-DIR-chat-390](fresh-ui/step-02-frame/check-DIR-chat-390.png)
- [check-DIR-chat-768](fresh-ui/step-02-frame/check-DIR-chat-768.png)
- [check-DIR-chat-dark-xl-1280](fresh-ui/step-02-frame/check-DIR-chat-dark-xl-1280.png)
- [check-DIR-chat-dark-xl-360](fresh-ui/step-02-frame/check-DIR-chat-dark-xl-360.png)
- [check-DIR-chat-dark-xl-390](fresh-ui/step-02-frame/check-DIR-chat-dark-xl-390.png)
- [check-DIR-chat-dark-xl-768](fresh-ui/step-02-frame/check-DIR-chat-dark-xl-768.png)
- [check-DIR-home-1280](fresh-ui/step-02-frame/check-DIR-home-1280.png)
- [check-DIR-home-360](fresh-ui/step-02-frame/check-DIR-home-360.png)
- [check-DIR-home-390](fresh-ui/step-02-frame/check-DIR-home-390.png)
- [check-DIR-home-768](fresh-ui/step-02-frame/check-DIR-home-768.png)
- [check-DIR-home-dark-xl-1280](fresh-ui/step-02-frame/check-DIR-home-dark-xl-1280.png)
- [check-DIR-home-dark-xl-360](fresh-ui/step-02-frame/check-DIR-home-dark-xl-360.png)
- [check-DIR-home-dark-xl-390](fresh-ui/step-02-frame/check-DIR-home-dark-xl-390.png)
- [check-DIR-home-dark-xl-768](fresh-ui/step-02-frame/check-DIR-home-dark-xl-768.png)
- [check-DIR-menu-360](fresh-ui/step-02-frame/check-DIR-menu-360.png)
- [check-DIR-menu-390](fresh-ui/step-02-frame/check-DIR-menu-390.png)
- [check-DIR-menu-768](fresh-ui/step-02-frame/check-DIR-menu-768.png)
- [check-DIR-menu-dark-xl-360](fresh-ui/step-02-frame/check-DIR-menu-dark-xl-360.png)
- [check-DIR-menu-dark-xl-390](fresh-ui/step-02-frame/check-DIR-menu-dark-xl-390.png)
- [check-DIR-menu-dark-xl-768](fresh-ui/step-02-frame/check-DIR-menu-dark-xl-768.png)
- [check-DIR-scan-1280](fresh-ui/step-02-frame/check-DIR-scan-1280.png)
- [check-DIR-scan-360](fresh-ui/step-02-frame/check-DIR-scan-360.png)
- [check-DIR-scan-390](fresh-ui/step-02-frame/check-DIR-scan-390.png)
- [check-DIR-scan-768](fresh-ui/step-02-frame/check-DIR-scan-768.png)
- [check-DIR-scan-dark-xl-1280](fresh-ui/step-02-frame/check-DIR-scan-dark-xl-1280.png)
- [check-DIR-scan-dark-xl-360](fresh-ui/step-02-frame/check-DIR-scan-dark-xl-360.png)
- [check-DIR-scan-dark-xl-390](fresh-ui/step-02-frame/check-DIR-scan-dark-xl-390.png)
- [check-DIR-scan-dark-xl-768](fresh-ui/step-02-frame/check-DIR-scan-dark-xl-768.png)
- [check-SE-scan-1280](fresh-ui/step-02-frame/check-SE-scan-1280.png)
- [check-SE-scan-360](fresh-ui/step-02-frame/check-SE-scan-360.png)
- [check-SE-scan-390](fresh-ui/step-02-frame/check-SE-scan-390.png)
- [check-SE-scan-768](fresh-ui/step-02-frame/check-SE-scan-768.png)
- [check-SK-scan-1280](fresh-ui/step-02-frame/check-SK-scan-1280.png)
- [check-SK-scan-360](fresh-ui/step-02-frame/check-SK-scan-360.png)
- [check-SK-scan-390](fresh-ui/step-02-frame/check-SK-scan-390.png)
- [check-SK-scan-768](fresh-ui/step-02-frame/check-SK-scan-768.png)

Visual approval: pending with the owner
