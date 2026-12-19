# 031 · Access administration

## Back end

| Change | Purpose |
| --- | --- |
| `20261219130000_iam_directory.up.sql` | Creates two indexed, company-scoped tables with standard audit and version columns. |
| `iam_project_directory` | Stores a project reference, project director user ID and descriptions for project profit and store cost centres. |
| `iam_designations` | Stores a unique designation code per company with name, grade and level. |
| `20261219130000_iam_directory.down.sql` | Drops only these two tables. Export the data first. |
| `GET /api/v1/iam/assignments` | Returns current role assignments and their scope. Access requests still use `GET /api/v1/iam/home` and its protocol state and issued numbers. |
| `GET /api/v1/iam/effective-access` | Uses the permission baseline and authorization service to resolve each person’s granted keys in each permitted project. |
| `GET /api/v1/iam/policy` | Reads the password minimum, password history and company and role MFA requirements from the authentication service's rules. |
| `GET /api/v1/iam/organisation` | Reads project locations, sites and the company designation catalogue. |
| `GET /api/v1/iam/projects` | Reuses project details, sites, stores and work breakdown rows through the organization permission. |
| `GET /api/v1/iam/org-chart` | Resolves the seeded reporting lead and active team per project. |
| `GET /api/v1/iam/cost-centres` | Projects the existing store codes as cost centres and project codes as profit centres with persisted purposes. |
| `GET /api/v1/iam/login-history` | Combines security audit events for project members with dated account observations. Each source is labeled. |

The existing registry and flag `ff.iam.p0203` cover all eight pages. Assignments and Effective Permissions require `iam.assignment.view`. Policy and Login History require `iam.security.view`. The four organisation pages require `org.view`. All eight routes validate scope before reading records. No new flags or permissions were needed.

The screens remain read-only. The existing workflow handles approval decisions. Seed provisioning requires the existing create permission, runs within the guarded demo transaction, uses stable keys and writes one audit record per insertion.

## Files

| File | Change |
| --- | --- |
| `src/server/modules/iam/directory.js` | Adds directory provisioning, scoped projections and shared MFA requirements. |
| `src/server/modules/iam/routes.js` | Registers eight protected GET routes. |
| `src/server/modules/iam/service.js` | Dispatches directory requests and shares MFA enforcement with the policy view. |
| `src/server/modules/proj/index.js` | Separates the authorized project query from the existing project route’s permission checks. |
| `src/server/modules/registry.js` | Lists both new tables. |
| `seeds/demo/designations.js` | Holds the designation data previously in the HR client. |
| `src/client/modules/hr/people.js` | Preserves HR imports of that catalogue. |
| `seeds/demo/iam.js` | Supplies project director and centre descriptions. |
| `seeds/demo/two-projects.js` | Calls the new provisioning service in the existing seed transaction. |
| `docs/erp/DB_CHANGES.md` | Records migration and rollback scope. |
| `docs/erp/CLS_FULLSTACK_STATUS.md` | Updates database and API inventory. |
| `src/client/modules/iam/pages/adminRows.js` | Maps live responses to accessible labels, facts, Indian number formatting and dated history. |
| `src/client/modules/iam/pages/AccountPage.jsx` | Adds directory views, designation and assignment tabs, policy settings and approval steps. |
| `src/client/modules/iam/strings.js` | Adds Telugu labels for the eight screens. |
| `src/client/platform/workdesk/AdminPage.jsx` | Replaces sample lists with the authenticated IAM page loader. |
| `src/client/platform/workdesk/WorkList.jsx` | Exposes expansion state and omits fabricated dates on undated directory rows. |
| `tests/foundation-start.test.js` | Checks migration and audit totals. |
| `tests/iam-routes.test.js` | Tests both projects, allowed fields, denial, flag checks and invalid scopes on all eight routes. |
| `e2e/iam-pages.spec.js` | Checks all 14 routes, including assignment and designation tabs, role details and responsive layouts. |

## 360 px review

All eight original pages fit at 360 px and had no undersized controls. The main issues were missing context, generic demo labels and lists that did not expose their records. Details now open inline on phones and beside lists on desktop.

| Screen | Pattern | Finding and change | 360 px | 1280 px |
| --- | --- | --- | --- | --- |
| Assignments | List | Requests obscured active grants. Separate tabs show both and include approval progress. | [Phone](fresh-ui/031/assignments-360.png) | [Desktop](fresh-ui/031/assignments-1280.png) |
| Effective Permissions | List | Role names alone did not show granted keys. Details list searchable permissions. | [Phone](fresh-ui/031/effective-access-360.png) | [Desktop](fresh-ui/031/effective-access-1280.png) |
| Authentication Policy | Settings | Fixed examples obscured actual requirements. Settings now show password and two-step rules. | [Phone](fresh-ui/031/policy-360.png) | [Desktop](fresh-ui/031/policy-1280.png) |
| Organisation | List | A fixed site list and browser-only designations lacked a shared data source. Both tabs now use company data. | [Phone](fresh-ui/031/organisation-360.png) | [Desktop](fresh-ui/031/organisation-1280.png) |
| Projects & Sites | List | The summary crowded location, work and value together. Facts now separate contract, dates and sites. | [Phone](fresh-ui/031/projects-360.png) | [Desktop](fresh-ui/031/projects-1280.png) |
| Organisation Chart | List | Sample indentation implied reporting lines. Lead and reporting labels now identify relationships. | [Phone](fresh-ui/031/org-chart-360.png) | [Desktop](fresh-ui/031/org-chart-1280.png) |
| Cost & Profit Centres | List | Examples lacked clear sources. Details identify the project or store and purpose. | [Phone](fresh-ui/031/cost-centres-360.png) | [Desktop](fresh-ui/031/cost-centres-1280.png) |
| Login History | List | Sample times implied actual sign-ins. Day-only observations stay separate from timestamped audit events. | [Phone](fresh-ui/031/login-history-360.png) | [Desktop](fresh-ui/031/login-history-1280.png) |

## Scope and checks

The demo retains the original single-director reporting model. Cost and profit centres use existing store and project identifiers. Project membership determines which account events appear, since authentication itself is company-wide. An event may therefore appear in each project of a shared user. No synthetic login events or approval decisions were created.

- All four IAM route tests and 59 foundation tests passed. Database lint checked 68 tables. The permission audit checked 26 IAM handlers, 30 roles and 63 permissions.
- Fresh migration and integrity checks passed for 28 migrations and one company audit chain. Demo runs wrote 1,817 rows including audit and then zero.
- Lint, type checking, production build, bundle budget and whitespace checks passed.
- All six focused Playwright projects for home and pages passed at 360, 390, 768 and 1280 px. The test helpers checked normal and XL layout, 44 px controls, overflow and console errors. See [all captures](fresh-ui/031/).
- Full regression passed 105 unit and integration tests, 159 browser tests and 75 route checks.

Visual approval: approved by the owner
