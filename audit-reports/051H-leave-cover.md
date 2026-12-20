# 051H · Leave cover and HR dashboard

A request with open work requires an eligible project substitute. The leave form shows the items and accepts handover notes. The substitute receives an acceptance task. The final approval waits for acceptance. A dated handover transfers visible duties and delegates approval steps subject to the cover's limits. The manager is the fallback when eligible. The first working day back ends cover and creates return summaries. A substitute may retain an unfinished item. Managers can propose a same-day cover for a missed shift.

GET and POST `/api/v1/hr/cover` serve the board, acceptance, retention and absence actions. The existing leave routes and HR_WORK resolver perform the handover. The new gate is `ff.hr.p0702`. The board uses `ui.home.view` with participant and project checks. The HR dashboard retains its existing permissions. The migration adds `cover_id` and `instance_id` to `wf_delegations`. Module authors can register duties through `registerCoverSource`.

## Scope and dependencies

Existing project chat already includes authorized project members. A dated cover label identifies the substitute there. The later chat system will supply custom groups. Each demo project has one site. Counts stay unallocated if several sites exist without individual site postings. Overtime plans need a planning source. Historical seeded leave remains unchanged. New requests enforce cover where an employee is linked to a user with open work.

## Database

The migration pair is `migrations/20261220050600_leave_cover.up.sql` and `migrations/20261220050600_leave_cover.down.sql`. The up script installs the change. The down script reverses it. Both are tracked in `docs/erp/DB_CHANGES.md`.

Each table includes id, company_id, created_at, created_by, updated_at, updated_by, deleted_at and version. The additional columns follow.

- `hr_cover_items` — cover_id, item_id, keep

- `hr_covers` — project_id, request_id, person, substitute, start_on, end_on, state, notes, summary

## Files

- `src/server/modules/updates/cover.js` — Resolves substitutes, acceptance, transfers, returns and absences.

- `src/server/modules/updates/dashboard.js` — Builds the additional HR figures.

- `src/server/modules/hr/requests.js` — Validates the request and supplies handover choices.

- `src/server/modules/hr/index.js` — Exposes coverage at approval and applies the decision.

- `src/server/platform/workflow/repository.js` — Restricts dated delegation to the assigned instance.

- `src/server/modules/msg/media.js` — Supplies dated cover names within project chat membership.

- `src/client/modules/hr/RequestPages.jsx` — Adds the cover picker, checklist and notes.

- `src/client/modules/hr/home/labels.js` — Adds Telugu labels for handover actions.

- `src/client/platform/messages/Chat.jsx` — Displays active project cover.

- `src/client/modules/updates/Pages.jsx` — Provides the cover board, gaps and return summaries.

- `src/client/modules/updates/Dashboard.jsx` — Presents HR detail and links to cover.

- `seeds/demo/two-projects.js` — Preserves the existing historical example.

- `tests/hr-leave-cover.test.js` — Checks eligibility, transfer, return and the live approval flow.

- `e2e/hr-cover.spec.js` — Checks the leave form and accepts a handover.

- `src/client/modules/updates/labels.js` — Supplies shared English and Telugu text.

- `src/client/modules/updates/updates.css` — Keeps the shared panels compact and enforces minimum touch sizes.

- `src/server/modules/updates/index.js` — Registers the service and the settings protocol.

- `src/server/modules/updates/store.js` — Resolves company, user, project and audit context.

## Verification

- The fresh demo database applied 52 migrations. Reseeding wrote zero additional rows. Integrity, foreign keys, checksums and the company audit chain passed.
- The migration suite passed 59 checks. Database lint checked 132 tables. The permission audit checked 26 IAM routes, 30 roles and 83 permissions.
- Lint, type checking, production build and bundle limits passed. The API smoke walk passed 68 HTTP checks.
- Focused browser checks covered 360, 390, 768 and 1280 px, standard and enlarged text, page width and touch targets.
- The final unit run passed 151 tests. The full browser run passed 250 of 252 on the first run. The tablet HR home and mobile designation and site-proof tests both passed on fresh servers. A separate desktop export rerun also passed.
- The separate final route suite passed all 141 checks, including both HR cases. The HTML review files loaded all 32 screenshots with zero horizontal overflow at each of the four widths.

## Screenshots

[hr-cover-1280](fresh-ui/051H/hr-cover-1280.png)

[hr-cover-360](fresh-ui/051H/hr-cover-360.png)

[hr-cover-390](fresh-ui/051H/hr-cover-390.png)

[hr-cover-768](fresh-ui/051H/hr-cover-768.png)

[leave-request-1280](fresh-ui/051H/leave-request-1280.png)

[leave-request-360](fresh-ui/051H/leave-request-360.png)

[leave-request-390](fresh-ui/051H/leave-request-390.png)

[leave-request-768](fresh-ui/051H/leave-request-768.png)

Visual approval: pending with the owner
