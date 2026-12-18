# 004 · Approval protocol

The baseline at `0a5b824` contained IAM and the workdesk components. This step adds a single shared workflow service. The CLS Infra demo shows a Finance return followed by a second submission in both Lakeview Residency and NH-44 Bridge Package. Sign in as `ramesh.p` or `venkat.s` in a seeded local demo and open the waiting request on Home or My work.

## Storage

Both migrations have paired `.up.sql` and `.down.sql` files. The first migration, `20261218160000_wf_maker_role`, creates the first nine tables. The second, `20261218160001_wf_company_activation`, keeps each company's selection separate. Every table includes id, company_id, created_at, created_by, updated_at, updated_by, deleted_at and version. Amounts and limits are integer paise.

| Table | Added domain columns |
| --- | --- |
| wf_definitions | chain, revision, steps, active |
| wf_instances | doc_type, doc_id, doc_no, project_id, amount, context, definition_id, submitted_by, maker_name, maker_role_code, maker_designation, cycle, status |
| wf_tasks | instance_id, cycle, seq, role, assignee, due_by, action, comment |
| wf_history | instance_id, cycle, seq, ordinal, action, comment, actor_name, role |
| wf_matrix | project_id, role, user_id |
| wf_authority_limits | role, user_id, max_paise |
| wf_delegations | role, user_id, delegate_id, starts_at, ends_at |
| wf_outbox | event, payload, delivered_at |
| wf_requests | request_key, fingerprint, response |
| wf_activations | chain, definition_id |

## API and integration

All routes share the prefix `/api/v1/workflow`. The `ff.workflow.protocol` flag is enabled in development, test and the opted-in CLS demo. The existing flag service keeps it off in staging and production.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /protocol | Maker, current cycle, steps, waiting users, history and allowed actions for docType and docId |
| GET | /protocol/mine | Waiting, sent-back and done lists with project, search, sort and pagination |
| GET | /protocol/signoff | Maker, PM and Finance reviewers, most recent approval and status |
| GET | /tasks | Current user's waiting tasks |
| POST | /tasks/:id/act | Decide the current task |
| GET | /instances/:id | Read a scoped instance |
| POST | /instances/:id/resubmit | Start the next cycle after a return |
| POST | /instances/:id/withdraw | Withdraw before the first approval of this cycle |
| GET | /definitions | List versions and the company's active choices |
| POST | /definitions/:id/activate | Select a version for new instances in this company |

Module services call `workflow(deps).submit(actor, input, key)` with a trusted document number, type, ID, project ID, amount and optional revisionType and impactDays. Register `deps.workflowResolvers[docType]` with a synchronous `canView(actor, docId)` and an optional chain selector. Unknown types fail closed. Only the guarded CLS demo supplies default access to TEST_DOC. New modules must supply their own document visibility and business events. The budget, planning, finance and payroll server modules do not yet exist in this checkout.

The permissions are `workflow.protocol.view`, `workflow.protocol.submit`, `workflow.protocol.act` and `workflow.definition.manage`. Role assignments, project scope, module visibility, matrix restrictions, delegation dates and authority limits apply. A company-wide SYSADM can activate a version. Existing instances keep their original version. The maker cannot approve, and a person can approve only once per cycle. A return needs five trimmed characters and creates a maker task. A rejection ends the workflow. Due times remain empty unless a definition supplies dueHours.

Writes require an idempotency key. An instance change writes history, an audit record and an outbox event in the same transaction. The event names follow `workflow.<docType>.<action>` for submit, approve, return, resubmit, reject, withdraw and acknowledgement steps. The optional synchronous `onWorkflowEvent(name, payload)` handler runs in that transaction. Unhandled events remain in the outbox. No external delivery worker was configured.

## Seeded version 1 chains

| Template | Steps |
| --- | --- |
| STANDARD_PROJECT | PM → FIN → PD → DIR at or above ₹50 crore |
| PROJECT_CONTROL | PCMGR → PM → FIN → PD → DIR at or above ₹50 crore |
| PLAN_LIGHT | PCMGR → PM with FIN shown as skipped |
| STANDARD_PROJECT_NO_MONEY | PM → PD with FIN shown as skipped |
| FIN_MASTER | Accounts Manager unless the maker holds that role → CFO |
| HR_PAY | HR Manager → Director after submission |

FIN uses ACCMGR. The Director threshold is 50,000,000,000 paise. Budget, change and contingency documents use PROJECT_CONTROL. EOT and Scope baselines use PROJECT_CONTROL, while other planning documents use PLAN_LIGHT.

## Screen changes

| File under src/client | Change |
| --- | --- |
| platform/workdesk/ApprovalProtocol.jsx | Maker, step states, current assignees, history by cycle, remark dialog, actions and PhoneActionBar |
| platform/workdesk/approval.css | Responsive steps, phone sheet, action layout and history |
| platform/workdesk/index.js | Shared component export |
| modules/workflow/Approvals.jsx | Inbox and document detail for Home and My work |
| modules/workflow/index.js | Route, permission and flag for /work/approvals |
| modules/workflow/api.js | Authenticated workflow requests with write keys |
| modules/workflow/labels.js | English and Telugu labels and IST timestamps |
| platform/shell/AppShell.jsx | Navigation and gated inbox |
| modules/ui/LaunchpadPage.jsx | Shows approvals above the separate task counts on Home |
| platform/workdesk/ModuleHome.jsx | Places the inbox before other tasks in My work |
| platform/print/signOff.js | Convert protocol records into report signatures |
| platform/print/reportDocument.js | Defer workflow sign-off until server data arrives |
| platform/print/ReportPhoneView.jsx | Load live sign-off for document reports |
| platform/print/DownloadButtons.jsx | Refresh approval state before PDF or Excel export |

## Verification

- Migrations applied cleanly and a second run found nothing pending. The foundation suite passed all 24 tests, including eight workflow tests and rollback checks.
- Database lint checked 24 tables. The permission audit checked 10 workflow routes and 13 IAM routes against 30 roles and 25 permissions.
- Lint, TypeScript and the production build passed. Vite warned about two third-party lucide-react module directives.
- The complete suite passed 39 unit tests and 84 Chromium tests. The route command separately passed 30 of those browser tests. Foundation and route checks overlap with the complete suite.
- The repository has no e2e/cls-page-helpers.js. The approval spec uses the existing everySize helper in e2e/admin-checks.js, plus explicit overflow, touch height and sticky bar checks. The shared second project exercises send-back, maker resubmission and withdrawal on desktop.
- The implementation and evidence are local to this workspace. No remote publication or pull request was requested.

## Screenshots

[Phone 360](fresh-ui/004/protocol-360.png) · [Phone 390](fresh-ui/004/protocol-390.png) · [Tablet 768](fresh-ui/004/protocol-768.png) · [Desktop 1280](fresh-ui/004/protocol-1280.png)

[History](fresh-ui/004/history-360.png) · [Send back](fresh-ui/004/send-back-360.png) · [Home](fresh-ui/004/home-360.png) · [My work](fresh-ui/004/work-360.png)

Visual approval: approved by the owner
