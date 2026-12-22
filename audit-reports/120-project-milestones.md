# 120 · Projects · Milestones

## Back end

### Migration and storage

| File or table | Change |
| --- | --- |
| `migrations/20261222113800_proj_milestones.up.sql` | Adds four scoped tables, foreign keys, constraints and indexes. |
| `migrations/20261222113800_proj_milestones.down.sql` | Preserves contract evidence and accounting history on rollback. The up script can run again. |
| `proj_milestones` and `proj_records` | Reuses existing record IDs, names, dates, version, status, basis, time, shares, release terms and flags. |
| `proj_contracts` and `proj_clauses` | Reuses existing LD text, rate and cap fields. Updates the Milestone terms clause when terms change. |
| `proj_milestone_tracking` | Links the record to a client milestone and stage. Stores the note, work or billing basis, actual paise and last notified target. |
| `proj_milestone_dates` | Records previous and new targets, actor, time, reason and applicable extension of time. |
| `proj_milestone_money` | Records one deduction or release per milestone and bill with posting date, reason and integer paise. |
| `ctr_milestones` | Provides the client milestone reference, code and amount for an authorized payment lookup. |
| `core_record_files` | Uses the existing file service and MILESTONE purpose, including evidence added after achievement. |
| `core_posting_queue` | Receives a single posting per approved bill movement through the existing event service. |

### API

All paths start with `/api/v1`. Each operation checks company and project access. Writes use the existing idempotency, transaction and audit services.

| Method and path | Result |
| --- | --- |
| `GET /proj/projects/:id/milestones` | Register with server status, timing, progress, stage, amounts, history, LD, evidence permissions and totals. |
| `POST /proj/projects/:id/milestones` | Validates and adds one milestone and synchronizes its terms. |
| `POST /proj/projects/:id/milestones/micro` | Previews 15-day targets through completion or saves the named proposals, skipping reserved codes. |
| `POST /proj/projects/:id/milestones/usual` | Adds unused codes from the same templates as project setup. |
| `PATCH /proj/milestones/:id` | Version-checked achievement, waiver, note, target change, flags or linkage. A contractual move needs an approved extension. |
| `DELETE /proj/milestones/:id` | Soft-deletes an unprotected site milestone with a matching version. |
| `PATCH /proj/projects/:id/milestones/:code` | Retains achievement by code for existing callers. |
| `GET /bill/control-tower?projectId=…` | Returns scoped billed progress, its contract value equivalent and recorded deduction totals. |
| `GET /proj/home?projectId=…` | Adds late or at-risk counts, held paise and the next milestone per project. |

The existing `ff.proj.p1001` contract flag runs under `ff.proj.p1004`. Reading needs `proj.project.view`. Changes need `proj.milestone.manage` for Planning or Project Controls Manager. Billing and linked contract amounts use `bill.control_tower.view` and `ctr.contract.view`. Evidence also uses `ff.core.files` and core file rights.

A missed date emits `proj.milestones.late` once per target. A successful achievement emits `proj.milestone.achieved`. Bill entries emit `proj.milestone.withheld` or `proj.milestone.released`. A note or a calculated exposure cannot post money.

### Server test coverage

- `tests/proj-milestones.test.js` exercises six statuses, date and progress thresholds, daily and weekly LD, planned and actual paise, bill replay, releases, over-release protection, approval boundaries, history, waiver, soft deletion, repeated lists, permissions and event counts.
- `tests/foundation-files.test.js` verifies a scoped proof can be attached after achievement.
- `tests/proj-home.test.js` reconciles dashboard totals against the scoped registers.
- `tests/proj-routes.test.js` checks compatibility with the achievement-by-code route using a completed date.
- `tests/foundation-start.test.js` checks migration replay, rollback, foreign keys and health at migration 91.

## Implementation files

| File | Change |
| --- | --- |
| `src/server/modules/proj/milestones.js` | Implements scoped calculations, changes, history, notifications and bill movements. |
| `src/server/modules/proj/setup.js` | Shares validation and persistence between setup and the register. |
| `src/server/modules/proj/contracts.js` | Registers routes, resolves scope and checks write rights before replay. |
| `src/server/modules/proj/provision.js` | Resolves file access against the milestone and its project. |
| `src/server/modules/proj/home.js` | Computes new tiles and upcoming work from the same register. |
| `src/server/modules/proj/index.js` | Registers the four added tables. |
| `src/server/index.js` | Checks for newly late dates on the existing scheduler. |
| `src/client/modules/proj/Milestones.jsx` | Implements the WorkList, timeline, phone cards, detail sheet, forms, proof and pending changes. |
| `src/client/modules/proj/milestones.css` | Styles responsive targets, chip scrolling, timeline and panels. |
| `src/client/design-tokens.css` | Adds an amber caution color for light, dark and high-contrast themes. |
| `src/client/modules/proj/Summary.jsx` | Opens the register on the contract’s Milestones tab. |
| `src/client/modules/proj/Workspace.jsx` | Routes combined dashboard totals into project-specific filtered lists. |
| `src/client/modules/proj/contractTerms.js` | Shares standard milestone templates and reads supported LD clauses. |
| `src/client/modules/proj/Wizard.jsx` | Uses the shared templates for setup. |
| `src/client/modules/proj/home/homeConfig.js` | Adds both dashboard tiles and Indian currency formatting. |
| `src/client/modules/proj/home/ProjHomePage.jsx` | Shows the next target and time remaining on phones. |
| `src/client/modules/proj/labels.js` | Adds Telugu labels. |
| `src/client/platform/files/upload.js` | Sends queued achievements with their original owner and idempotency key. |
| `src/client/platform/workdesk/RecordFiles.jsx` | Supports milestone proof and separates queued changes from photo uploads. |
| `e2e/proj-milestones.spec.js` | Tests filters, stages, date validation and history, creation, proof, offline sync and read-only controls. |
| `e2e/proj-home.spec.js` | Tests both tiles, project selection and upcoming cards using the example date. |
| `docs/erp/DB_CHANGES.md` | Documents the additive migration and rollback. |
| `docs/erp/FLAGS.md` | Documents the existing gates used by the register. |
| `docs/erp/PERMISSION_BASELINE.json` | Defines milestone management, client contract reading and billing visibility. |

## Demo and interpretation

- The screenshots use 18 December 2026. Lakeview has seven milestones. M-05 was 12 days late, M-10 was six days early and M-14 was due in four days. The browser test attaches a real proof file and marks M-14 achieved in an isolated database.
- NH-44 has ten milestones and four payment links. M-04 was 20 days late. Its planned value is ₹21,50,00,000.00. Its 1% deduction is ₹86,00,000.00. The demo has no dated progress measurement for 20 October, so the actual value is left blank. The LD estimate is ₹4,30,000.00 per day with an ₹8,60,00,000.00 cap.
- The written 30-day risk rule conflicts with the December example for M-13. The target is 31 March 2027, 103 days away. The register shows Planned with the 50% versus 38% gap in December. The March test verifies At risk within 30 days.
- The demo has no linked client amounts or posted milestone deductions. The register shows missing amounts as — and recorded holdings as zero. The bill integration accepts approved movements and rejects duplicates or excessive releases. The client contract and billing workflows of Steps 22–23 remain separate. Until billing supplies its own ledger, billed value uses the project's recorded percentage and contract value. Stage labels use an explicit stage code where supplied, then the contract stage name or cumulative weights.
- The attachment supplied the brief only. The design ZIP was unavailable, so the screens follow the existing workdesk and the specified sizes.

## Verification

| Check | Observed result |
| --- | --- |
| Fresh migration and demo seed | 91 migrations. First run wrote 63,367 rows including audit. Repeat wrote zero. |
| Database lint | 231 tables passed. |
| Permission audit | 726 method and path pairs, 34 roles and 150 permissions passed. |
| Lint, type check, production build and bundle budget | Passed. |
| Focused server checks | All 22 initial tests passed. All five milestone tests passed after adding the client amount and billed-value access test. |
| Milestone browser tests | Three passed. A follow-up phone run passed after adjusting amount spacing. |
| Dashboard browser tests | Three passed, including both new tile links and upcoming phone cards. |
| Compact layout and shell visual tests | Six passed. |
| Development server | Health and front page returned HTTP 200. Signed-in requests checked milestone, billing and dashboard figures on both projects. |
| Migration suite | 61 of 61 passed. A test-only keep-alive adjustment prevented an idle socket reset after synchronous audit verification. |
| Node suite | 300 of 300 passed, zero skipped. |
| Projects route check | All 21 cases passed across seven Projects specs on three device profiles. |
| Repository-wide browser suite | 379 of 381 passed on the first run. Both failing scenarios passed on mobile, tablet and desktop after the test corrections below. All six rerun cases passed. |

The desktop navigation check now verifies the displayed Projects count and expanded links against the signed-in navigation response. The demo user had 19 links. The old check expected 14. The mobile rent check now waits for a saved draft ID and the record panel before verifying that reopening returns to the same URL. The preview card also contained the rent total and could satisfy the earlier check too soon. Both changes are confined to browser tests.

The mobile project exercises 360 and 390 px. Tablet and desktop exercise 768 and 1280 px. The milestone tests use real SQLite fixtures, check overflow and touch targets, toggle XL text and test reconnection on the tablet.

## Screen review

| Screen | Small phone | Phone | Tablet | Desktop |
| --- | --- | --- | --- | --- |
| Projects dashboard | [360](fresh-ui/11-proj/120-dashboard-360.png) | [390](fresh-ui/11-proj/120-dashboard-390.png) | [768](fresh-ui/11-proj/120-dashboard-768.png) | [1280](fresh-ui/11-proj/120-dashboard-1280.png) |
| Next milestones on phone | [360](fresh-ui/11-proj/120-upcoming-360.png) | [390](fresh-ui/11-proj/120-upcoming-390.png) | Phone only | Phone only |
| Milestone register | [360](fresh-ui/11-proj/120-register-360.png) | [390](fresh-ui/11-proj/120-register-390.png) | [768](fresh-ui/11-proj/120-register-768.png) | [1280](fresh-ui/11-proj/120-register-1280.png) |
| Payment stages | [360](fresh-ui/11-proj/120-payments-360.png) | [390](fresh-ui/11-proj/120-payments-390.png) | [768](fresh-ui/11-proj/120-payments-768.png) | [1280](fresh-ui/11-proj/120-payments-1280.png) |
| Withholding and damages | [360](fresh-ui/11-proj/120-withholding-360.png) | [390](fresh-ui/11-proj/120-withholding-390.png) | [768](fresh-ui/11-proj/120-withholding-768.png) | [1280](fresh-ui/11-proj/120-withholding-1280.png) |
| Fortnightly milestones | [360](fresh-ui/11-proj/120-micro-360.png) | [390](fresh-ui/11-proj/120-micro-390.png) | [768](fresh-ui/11-proj/120-micro-768.png) | [1280](fresh-ui/11-proj/120-micro-1280.png) |
| Achievement and proof | [360](fresh-ui/11-proj/120-achievement-360.png) | [390](fresh-ui/11-proj/120-achievement-390.png) | [768](fresh-ui/11-proj/120-achievement-768.png) | [1280](fresh-ui/11-proj/120-achievement-1280.png) |

Visual approval: pending with the owner
