# 005 · Revision mode

The shared register tracks the version in force, the approval in progress and the changes between versions. An approved document stays in force until the replacement receives its final approval. The owner retains the document content.

## Try the demo

With the opted-in CLS Infra demo, sign in as `kavitha.n`. Select **Lakeview**, open **My work → Revisions**, then select **Compare**. Rev 0 totals ₹1,55,000 and Rev 1 totals ₹2,05,000. Earthwork increased by ₹20,000, temporary works decreased by ₹30,000 and reinforcement added ₹60,000. The net change is ₹50,000. Switching the direction reverses the amounts and signs. In **NH-44 Bridge**, Rev 0 remains in force while Rev 1 waits with Finance.

## Register

`migrations/20261218170000_core_revisions.up.sql` and its paired `.down.sql` add three tables. All have id, company_id, created_at, created_by, updated_at, updated_by, deleted_at and version.

| Table | Domain columns |
| --- | --- |
| core_revisions | entity_type, entity_key, record_id, rev_no, parent_revision_id, project_id, reason_type, reason, status, workflow_instance_id, summary_json, effective_from, approved_at, superseded_at |
| core_revision_lines | revision_id, line_key, change_kind, old_json, new_json, old_amount, new_amount |
| core_revision_reasons | code, label |

Revision and parent IDs are integers. Project codes and workflow UUIDs use TEXT to match the current IAM and workflow schemas. Amounts use integer paise. Each company, entity type and key has unique revision numbers, at most one open revision and at most one revision in force. Rejection and cancellation preserve the previous approved version. A subsequent draft uses the next number and points to the version in force, bypassing any closed drafts in the comparison lineage.

The migration seeds existing companies. Company creation seeds the same nine reasons for new companies. These are RATE_CHANGE, NEW_ITEM, QTY_CHANGE, SCOPE_CHANGE, EOT, RESEQUENCE, COST_CODE_MAPPING, CORRECTION and OTHER. Each owner supplies an allowed subset. Rev 0 receives OTHER and “Baseline” automatically. All later reasons require at least ten trimmed characters.

## API

| Method and path | Result |
| --- | --- |
| GET /api/v1/core/revisions?entityType=TEST_REVISION&entityKey=LVR-A | Newest first with status flags, summary, approvers and current step |
| GET /api/v1/core/revisions/:id | One scoped revision |
| GET /api/v1/core/revisions/compare?a=&b= | Changes from a to b, summary differences and changed-line totals |
| GET /api/v1/core/revision-reasons?entityType=TEST_REVISION | Company reasons filtered by the owner |
| POST /api/v1/core/demo-revisions/:projectId | Demo owner creates the next draft |
| POST /api/v1/core/demo-revisions/:projectId/:id/:action | Demo owner submits or cancels its own revision |

The two write handlers exist only in opted-in development and test demos. Each write requires an Idempotency-Key. The feature gate is ff.core.revisions, enabled for development, test and the CLS demo. The service checks core.revision.view or core.revision.create, project membership and the owning module's permissions. The linked approval uses Prompt 004's workflow checks.

## Owning module integration

Register `deps.revisionResolvers[entityType]` on the same dependencies used by the app and the workflow service. The owner provides `chain`, `reasons`, `canViewType(actor)`, `canView(actor, recordId)`, `canRevise(actor, recordId)`, and `snapshot(actor, recordId)`. The snapshot supplies an integer amount, optional summary, effectiveFrom, impactDays and the full set of comparison lines with stable lineKey and optional integer amount. The register stores only additions, changes and removals. It reconstructs each side of a comparison from its approved ancestors.

Call `revisions(deps)` inside the module transaction. Use `submitBaseline(actor, input, key)` for the first document. The service registers Rev 0 at final approval. Later, create a new content row in the owner, then use `openRevision(actor, input, key)`, `edit(actor, id, input, key)`, `submit(actor, id, key)` or `cancel(actor, id, key)`. The input identifies entityType, entityKey, recordId and projectId. New revisions also require reasonType and reason. An edit after a return preserves the original reason type and chain.

The workflow carries the reason type, amount change, days and a digest of the submitted snapshot. A changed snapshot blocks final approval even when the total still matches. Send-back makes the revision editable for its maker. Resubmission refreshes the snapshot and starts a new approval cycle. Workflow rejection and withdrawal close the revision. Final approval supersedes the previous version, activates the new one and records `core.revision.approved` in the outbox. A synchronous `onApproved(payload, actor)` hook can switch the owning module's record in that transaction. If the hook fails, the last approval, changes to the register and outbox write roll back together.

## Shared screens

| Source | Responsibility |
| --- | --- |
| platform/workdesk/RevisionBadge.jsx | Status words, current approver and superseding revision |
| platform/workdesk/RevisionHistory.jsx | Timeline, reasons, dates and approvers with links to approval details |
| platform/workdesk/RevisionCompare.jsx | Selectors, direction switch, summary changes, line table, phone cards and totals |
| platform/workdesk/StartRevisionSheet.jsx | Reason validation and optional File passed to the owner's onStart callback |
| platform/workdesk/revisions.css and index.js | Token-based responsive styles and exports |
| modules/revisions/api.js, labels.js and index.js | Server requests, English and Telugu labels, route and gate |
| modules/revisions/RevisionPage.jsx | Project demo, create, submit, cancel and compare |
| platform/shell/AppShell.jsx | Navigation from Home and My work |

The budget, planning and finance server modules have yet to be added. The two project examples use TEST_REVISION and the existing core demo records. Prompt 006's files API is absent. The demo disables the attachment input with an explanation. When file linking is available, the owner should link the selected File to `core_revisions` using the created revision ID. No separate file store was introduced.

## Verification

- Migration applied and the repeat found nothing pending. Database lint checked 27 tables. The permission audit covers 27 permissions and 30 roles, including four revision reads and two demo writes.
- Lint, type checking and production build passed. The bundler warned about third-party lucide-react directives.
- All 47 unit tests and 87 Chromium tests passed. The separate route check passed 33 of those browser tests. On a disposable seeded database, rollback and reapplication preserved prior workflow rows, seeded nine company reasons and passed the foreign key check. Rollback removes the register itself, so restore its backup to recover revision history.
- The 32 foundation checks include eight revision tests covering permissions, conflicts, rollback, resubmission, supersession, rejection, cancellation, comparison, idempotency and document integrity.
- A separate check of the production build with an isolated in-memory demo completed two full maker-to-director approval cycles at 360 and 1280 px.
- The browser spec uses the repository's everySize helper from e2e/admin-checks.js. It checks touch sizes and overflow directly because e2e/cls-page-helpers.js is absent.

## Screenshots

| Screen | 360 px | 390 px | 768 px | 1280 px |
| --- | --- | --- | --- | --- |
| history | [Phone](fresh-ui/005/history-360.png) | [Phone](fresh-ui/005/history-390.png) | [Tablet](fresh-ui/005/history-768.png) | [Desktop](fresh-ui/005/history-1280.png) |
| waiting | [Phone](fresh-ui/005/waiting-360.png) | [Phone](fresh-ui/005/waiting-390.png) | [Tablet](fresh-ui/005/waiting-768.png) | [Desktop](fresh-ui/005/waiting-1280.png) |
| compare | [Phone](fresh-ui/005/compare-360.png) | [Phone](fresh-ui/005/compare-390.png) | [Tablet](fresh-ui/005/compare-768.png) | [Desktop](fresh-ui/005/compare-1280.png) |
| start | [Phone](fresh-ui/005/start-360.png) | [Phone](fresh-ui/005/start-390.png) | [Tablet](fresh-ui/005/start-768.png) | [Desktop](fresh-ui/005/start-1280.png) |

[Phone totals at 360 px](fresh-ui/005/totals-360.png) · [Phone totals at 390 px](fresh-ui/005/totals-390.png)

Visual approval: approved by the owner
