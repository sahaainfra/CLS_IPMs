# 051E · Approval review and turnaround

Approvers can hold or reduce lines, add dated conditions, ask questions and compare resubmissions. The engine validates every change against the document resolver. A hold creates a maker draft and a work item. The submitted cycle retains its original snapshot. An unanswered question blocks decisions and pauses the deadline. Turnaround excludes the wait. Seen times and file references stay with the review. A final alert with conditions carries the wording “Approved with conditions”.

The new POST routes under `/api/v1/workflow` are `tasks/:id/query`, `queries/:id/answer`, `instances/:id/seen` and `tasks/:id/factor`. GET `turnaround` feeds the sign-off export. GET and POST `options` read settings and request changes. An independent manager proposes a change, HR reviews it and the Director approves it. Existing protocol view and act rights and `ff.workflow.protocol` apply. The setting uses `ui.agentic.team` and Director authority. Workflow events and the existing audit log record the decisions.

The migration adds `step_up_paise` and `fast_lane_paise` to `wf_authority_limits`. Step-up uses a fresh, session-bound IAM authenticator code, valid once for five minutes. A configured amount threshold applies on every device so switching browsers cannot bypass the check. Fast lane is off unless a versioned rule, an authorized limit and approval of the option are all present.

## Scope and dependencies

The line and rule tests use a document resolver with quantity lines. Future purchasing and billing modules supply their own field rules and write-back handlers. The starter checklist checks HR request title, expense title and payroll number. Existing seed records have no previous-cycle snapshot until a new cycle is captured. The named approval reference image was absent. The screenshots use the repository's workdesk styling.

## Database

The migration pair is `migrations/20261220050300_workflow_review.up.sql` and `migrations/20261220050300_workflow_review.down.sql`. The up script installs the change. The down script reverses it. Both are tracked in `docs/erp/DB_CHANGES.md`.

Each table includes id, company_id, created_at, created_by, updated_at, updated_by, deleted_at and version. The additional columns follow.

- `wf_conditions` — instance_id, cycle, owner_id, due, body

- `wf_cycle_snapshots` — instance_id, cycle, details

- `wf_factor_checks` — task_id, session_ref, passed, used

- `wf_held_drafts` — instance_id, cycle, maker, lines

- `wf_line_decisions` — instance_id, cycle, task_id, line_id, decision, reason, fields

- `wf_policy_changes` — code, setting, project_id

- `wf_queries` — instance_id, task_id, cycle, recipient, question, answer, answered_at, files, answer_files

- `wf_remark_files` — instance_id, cycle, task_id, files

- `wf_seen` — instance_id, cycle, user_id

- `wf_submit_checklists` — doc_type, item, kind, field, from_paise, mandatory

## Files

- `src/server/platform/workflow/upgrades.js` — Validates line decisions, files, queries, snapshots, factors and rule versions.

- `src/server/platform/workflow/service.js` — Extends the shared submit, resubmit and decision transactions.

- `src/server/modules/eng/index.js` — Mounts four protocol actions.

- `src/server/modules/updates/dashboard.js` — Calculates time per step, project, module and approver.

- `src/server/platform/events/routes.js` — Adds the conditional approval label to authorized alerts.

- `src/client/platform/workdesk/ApprovalProtocol.jsx` — Connects the review and verification sheet to existing actions.

- `src/client/modules/updates/Review.jsx` — Renders the checklist, decisions, clarification, differences and history.

- `src/client/modules/updates/Voice.jsx` — Converts audio notes for the existing file service.

- `src/client/platform/workdesk/RecordFiles.jsx` — Adds voice notes for approvals and handovers.

- `src/client/modules/workflow/Approvals.jsx` — Includes turnaround in the inbox.

- `src/client/modules/workflow/api.js` — Sends review actions with request keys.

- `src/client/modules/updates/Dashboard.jsx` — Provides signed Excel and PDF downloads.

- `tests/wf-upgrades.test.js` — Exercises review restrictions and replay protection for the factor.

- `e2e/approval-upgrades.spec.js` — Checks clarification and turnaround downloads.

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

[approval-upgrades-1280](fresh-ui/051E/approval-upgrades-1280.png)

[approval-upgrades-360](fresh-ui/051E/approval-upgrades-360.png)

[approval-upgrades-390](fresh-ui/051E/approval-upgrades-390.png)

[approval-upgrades-768](fresh-ui/051E/approval-upgrades-768.png)

Visual approval: pending with the owner
