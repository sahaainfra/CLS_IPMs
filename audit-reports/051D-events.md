# 051D · Events, posting queue, request replay and approval alerts

Listeners run synchronously in the writer's transaction. A failed listener rolls back the event and business write. Money events queue integer paise and named tax components. Synchronous JSON handlers can replay a stored response by actor, method, path and key. Conflicting request bodies return 409 and missing mandatory keys return 422.

- GET `/api/v1/core/events` uses core.audit.view and ff.core.p0103.
- GET `/api/v1/core/posting-queue` uses core.posting.view for Accounts Manager, CFO and Director within project scope.
- GET `/api/v1/ui/approval-alerts` uses workflow.protocol.view and the document resolver.

The demo produced 29 recorded approvals. The tests verify payroll visibility, a returned document approved in cycle two and a named release. Existing workflow and revision event names remain intact. Accounts posting awaits 291 and chat delivery awaits 330. No external payments, journals or messages were sent.

## Database

The migration pair is `migrations/20261220050200_shared_events.up.sql` and `migrations/20261220050200_shared_events.down.sql`. The up script installs the change. The down script reverses it. Both are tracked in `docs/erp/DB_CHANGES.md`.

Each table includes id, company_id, created_at, created_by, updated_at, updated_by, deleted_at and version. The additional columns follow.

- `core_idempotency_keys` — actor, method, path, request_key, request_hash, response_json, status

- `core_posting_queue` — event_id, module, event_name, doc_type, doc_no, doc_id, project_id, wbs_code, budget_line, cost_code, party, amount_paise, tax_split, posting_date, state, picked_at, journal_id, failure_reason

- `ntf_approval_alerts` — instance_id, doc_type, doc_id, number, project_id, module, cycle, final_act, approved_at, approved_by, posted_at, state

## Files

- `src/server/platform/events/index.js` — Defines synchronous events, money posting and final approval listeners.

- `src/server/platform/events/routes.js` — Filters event, posting and approval reads by permission.

- `src/server/platform/http/idempotency.js` — Stores request hashes and replays the original status and JSON.

- `src/server/platform/revisions/events.js` — Dispatches approved revisions to registered listeners.

- `src/server/platform/workflow/service.js` — Dispatches workflow transitions inside the transaction.

- `src/server/modules/registry.js` — Registers the new tables and endpoints.

- `scripts/permission-audit.mjs` — Checks route registration and permission names.

- `docs/erp/PERMISSION_BASELINE.json` — Grants the new queue read key.

- `docs/erp/NAMES_MAP.md` — Documents the four shared services.

- `tests/events.test.js` — Exercises definitions, rollback, delivery and reads.

- `tests/posting-queue.test.js` — Verifies queue entries, tax splits and project access.

- `tests/idempotency.test.js` — Exercises replay, conflicts and optional and required middleware.

- `tests/approval-alerts.test.js` — Verifies workflow cycles, visibility and named final acts.

- `tests/foundation-revisions.test.js` — Checks the existing revision event.

- `tests/foundation-start.test.js` — Checks the expanded migration, gate and audit counts.

## Verification

- Migration, rollback and repeatability checks passed. The database verified 47 migration checksums, 108 tables, foreign keys and the company audit chain. The second demo seed wrote zero rows.
- The permission audit passed with 30 roles and 80 permissions. All 59 foundation tests passed.
- Lint, type checking, production build, bundle budget and the full-stack API smoke walk passed.
- The first shared test run reached the login rate limit. Isolated personal test databases resolved the conflict without changing application limits. The final npm test run passed all 144 unit tests and all 237 browser tests, including app-frame and agentic, with no skips.
- All 126 route checks passed. The new pages were tested at 360, 390, 768 and 1280 pixels, including enlarged text and 44-pixel touch targets. Offline day close synchronized once on each browser profile.

Visual approval: not needed for this prompt (no screens)
