# 032 · Users and access verification

## Back end

Prompt 032 extends verification. It adds no tables, production endpoints, permissions or flags. The table covers the module as delivered through 031. IAM endpoints use the prefix `/api/v1/iam` unless another module is named.

| Server behavior | Migration or tables | HTTP route | Evidence | Result |
| --- | --- | --- | --- | --- |
| Project account observations and requests | 20261219100000_iam_access | GET /access | demo-two-projects, iamWalk | Passed |
| Dashboard, chips, step bars and role breakdown | 20261219110000_iam_account_roles | GET /home | iam-home, iamWalk | Passed |
| Open counts and pending approvals | ui_home and protocol tables | GET /api/v1/ui/launchpad and /api/v1/ui/home/needs-you | iam-home, iamWalk | Passed |
| Welcome and profile reads | 20261219120000_iam_profiles | GET /account with welcome or profile view | iam-routes, iamWalk | Passed |
| Versioned preferences with audit | 20261219120000_iam_profiles | POST /profile | iam-routes, iamWalk | Passed |
| Personal security and active sessions | iam_identity and iam_factors | GET /account with security or sessions view | foundation-auth, iam-routes, iamWalk | Passed |
| Users and security observations | iam_project_accounts | GET /home?view=users | iam-home, iam-routes, iamWalk | Passed |
| Assigned roles and member counts | iam_roles, iam_assignments | GET /roles | iam-routes, iamWalk | Passed |
| Assignment scope | iam_assignments | GET /assignments | iam-routes, iamWalk | Passed |
| Effective permission keys | iam_assignments and permission baseline | GET /effective-access | iam-routes, iamWalk | Passed |
| MFA and password requirements | iam_policy, iam_factor_policy | GET /policy | foundation-auth, iam-routes, iamWalk | Passed |
| Sites and designation catalogue | 20261219130000_iam_directory | GET /organisation | iam-routes, iamWalk | Passed |
| Project details, work breakdown and sites | 20261219040000_proj_projects | GET /projects | iam-routes, iamWalk | Passed |
| Reporting lead | 20261219130000_iam_directory | GET /org-chart | iam-routes, iamWalk | Passed |
| Centre purposes and identifiers | 20261219130000_iam_directory | GET /cost-centres | iam-routes, iamWalk | Passed |
| Sign-in observations and events | core_audit, iam_project_accounts | GET /login-history | iam-routes, iamWalk | Passed |
| Return, resubmit, manager and admin approvals | IAM_ACCESS and workflow tables | GET /api/v1/workflow/instances/:id, POST /api/v1/workflow/tasks/:id/act and /api/v1/workflow/instances/:id/resubmit | demo-two-projects, iamWalk | Passed |

### Fresh database and API walkthrough

- A new temporary test database applied 28 migrations. With `ERP_DEMO_SEED=true`, the first seed wrote 1,817 rows including audit and the second wrote zero. The audit chain verified.
- `npm run erp:migration-check` passed 59 tests. `npm run erp:db-lint` checked 68 tables. There is no `erp:schema-diff` script. `npm run erp:db-check` verified the schema against a fresh reference, integrity, foreign keys and migration checksums.
- `npm run erp:permission-audit` covered 26 IAM routes, 13 authentication aliases, 30 roles and 63 permissions. The smoke walk checked `ff.iam.p0203` in development and test, globally and for CLS. The existing keys cover all pages.
- `node scripts/fullstack_smoke.mjs` passed both scenarios. The IAM walk signed in through Express and verified all 15 navigation paths, denied operations, dashboard totals in all three scopes, profile persistence, duplicate rejection, account views, project-specific directory rows, and six distinct issued IAM numbers.
- IAM-0001 could not be returned without a remark. Ramesh P returned it with “Please verify the requested start date”. The maker resubmitted it. Ramesh P and Admin CLS approved cycle 2. History preserved the remark, the dashboard updated to Done, and the request left Needs You. The test used an isolated database.
- The platform walk also exercised revisions, comparisons, photo uploads, record attachments, numbering previews and audit verification. The IAM screens have no document revision or attachment operation. Those two checks therefore cover the shared services using the existing estimate scenario. An approval in the demo does not grant live system privileges.

## Screen review

The original design PNGs were unavailable. The comparison reference was the owner-approved Prompt 029 dashboard. At 390 and 1280 px, the viewport images had zero differing pixels. Full-page differences were confined to the dynamic IST timestamp. No layout adjustment was indicated. The current phone bar retains Home, My Work, Chat, My Day and More with the camera in the toolbar.

All pages use the shared work-desk kit. The dashboard uses the module home composition with the work list, status, detail panel, step bar and chart. Directory pages use searchable lists with desktop detail panels and inline phone details. Settings, record and form pages share the frame, panels, headings and control styles.

| Page | Pattern | 360 px | 1280 px |
| --- | --- | --- | --- |
| Users and access | Dashboard | [Phone](fresh-ui/27-iam/home-360.png) | [Desktop](fresh-ui/27-iam/home-1280.png) |
| Welcome | Record | [Phone](fresh-ui/27-iam/welcome-360.png) | [Desktop](fresh-ui/27-iam/welcome-1280.png) |
| My Profile | Form | [Phone](fresh-ui/27-iam/profile-360.png) | [Desktop](fresh-ui/27-iam/profile-1280.png) |
| Security & MFA | Settings | [Phone](fresh-ui/27-iam/security-360.png) | [Desktop](fresh-ui/27-iam/security-1280.png) |
| My Sessions | List | [Phone](fresh-ui/27-iam/sessions-360.png) | [Desktop](fresh-ui/27-iam/sessions-1280.png) |
| Users | List | [Phone](fresh-ui/27-iam/users-360.png) | [Desktop](fresh-ui/27-iam/users-1280.png) |
| Roles | List | [Phone](fresh-ui/27-iam/roles-360.png) | [Desktop](fresh-ui/27-iam/roles-1280.png) |
| Assignments | List | [Phone](fresh-ui/27-iam/assignments-360.png) | [Desktop](fresh-ui/27-iam/assignments-1280.png) |
| Effective Permissions | List | [Phone](fresh-ui/27-iam/effective-access-360.png) | [Desktop](fresh-ui/27-iam/effective-access-1280.png) |
| Authentication Policy | Settings | [Phone](fresh-ui/27-iam/policy-360.png) | [Desktop](fresh-ui/27-iam/policy-1280.png) |
| Organisation | List | [Phone](fresh-ui/27-iam/organisation-360.png) | [Desktop](fresh-ui/27-iam/organisation-1280.png) |
| Projects & Sites | List | [Phone](fresh-ui/27-iam/projects-360.png) | [Desktop](fresh-ui/27-iam/projects-1280.png) |
| Organisation Chart | List | [Phone](fresh-ui/27-iam/org-chart-360.png) | [Desktop](fresh-ui/27-iam/org-chart-1280.png) |
| Cost & Profit Centres | List | [Phone](fresh-ui/27-iam/cost-centres-360.png) | [Desktop](fresh-ui/27-iam/cost-centres-1280.png) |
| Login History | List | [Phone](fresh-ui/27-iam/login-history-360.png) | [Desktop](fresh-ui/27-iam/login-history-1280.png) |

[Full phone dashboard](fresh-ui/27-iam/home-full-390.png) · [Full desktop dashboard](fresh-ui/27-iam/home-full-1280.png) · [All widths](fresh-ui/27-iam/)

## Files and checks

- `scripts/fullstack_smoke.mjs` adds the IAM walkthrough and IAM flag checks.
- `e2e/iam-home.spec.js` saves current viewport and full-page images in the module review folder when `IAM_PAGES=27-iam`.
- `e2e/iam-pages.spec.js` from 030 and 031 captures all 14 account and administration pages in the same run.
- `docs/erp/IAM.md` records endpoint contracts, permissions, scope and profile privacy.
- `docs/erp/CLS_FULLSTACK_STATUS.md` links the completed module check.
- [Prompt 030](030-iam-pages.md) and [Prompt 031](031-iam-admin.md) contain the detailed implementation and before reviews.
- The two focused Playwright specs passed all six project runs. The 60 viewport files have the expected dimensions. Checks include regular and XL text, 44 px controls, horizontal overflow, console errors, record links and scoped navigation.
- Lint, type checking, production build, bundle budget and whitespace checks passed.
- Final regression passed 105 unit and integration tests, 159 browser tests and all 75 route checks.

Visual approval: approved by the owner
