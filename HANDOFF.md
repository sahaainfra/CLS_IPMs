# CLS Infra ERP · checkpoint 26 December 2026

Repository [sahaainfra/CLS_IPMs](https://github.com/sahaainfra/CLS_IPMs). ERP-017 was developed on `erp/ERP-017` from `c731257e`. The implementation was verified at `8f8d976dc7465f12f14247ef1cdfd9b8c042f7ee`. The report commit contains this file. Get current remote IDs with `git ls-remote origin refs/heads/erp/ERP-017 refs/heads/main`. To find the main merge for ERP-017, inspect `git log --first-parent --oneline origin/main --grep=ERP-017`.

## Owner instructions

Run normal checks and merge verified work into GitHub main in sequence. **Wait for a new explicit instruction before any full run** for 001, 002 or 003. Do not schedule a restart. This includes npm test, the route check and the complete site text walk. The previous timer was stopped. If the five-hour balance is available stop development at 5% remaining, save and verify the checkpoint. If it is unavailable, checkpoint at each milestone. Never push secrets, local databases or attachments.

## State

- 001 / ERP-016 was merged at `c731257e6c45dcba1f1ef9cc4f26a16695292c61` and verified on GitHub main. [Checks passed](https://github.com/sahaainfra/CLS_IPMs/actions/runs/51949244143). See [its report](docs/erp/prompt-log/ERP-016.md). Human terminology and visual review remain open.
- 002 / ERP-017 implementation finished. Read the [report](docs/erp/prompt-log/ERP-017.md) for real results and limitations. [Branch checks passed](https://github.com/sahaainfra/CLS_IPMs/actions/runs/51953129986), including unit tests. The 66 migration tests, six layout tests, six correction and register browser tests and 15 Words-only layout tests passed. Verify that the report is on origin/main and post-merge Actions succeeded before relying on the merge.
- 003 / ERP-065 follows ERP-017. It requires the finished ERP-017 report on origin/main. Next is the work RFQ and comparison prompt, then ERP-066. The original archives are owner attachments outside Git.

## What changed in ERP-017

- Migrations `20261226130000_word_changes` and `20261226130100_word_menu` with down scripts, database notes, flag and permission baseline. Company wording, named editors and second-person workflow, reviews, suggestions, undo, import, versioned offline lookup and exports. Server paths include `src/server/modules/core/wording/`, core routes, IAM, workflow, authorization and backup scope. Demo fixtures in `seeds/demo/`.
- Administration → Words under `src/client/modules/core/`, shared translation and validation under `src/shared/words/`, client shell, session and workbook reader, developer scripts for fitting, measuring and pulling words. Tests in `tests/words-*`, `e2e/words-*` and the page helpers. For the exact file list run `git diff --name-status c731257e...HEAD` on the branch.
- The demo wrote 85,271 rows including audit, then zero. Integrity, audit chain and 153 checksums passed. Earlier targeted service, grant, approval, live, offline, import, review, register, build, type, lint and print checks passed. The initial words check required fixes, then had 0 errors and 378 warnings. Earlier Words-only fit checks passed after a scrollport correction. The full walk has not run. The room file covers measured labels on Words only.
- The downloaded workbook contained 8,463 rows with a sign-off sheet. The first PDF exported 50 visible rows. The latest HTTP check verifies all filtered rows including live corrections. The revised PDF downloaded with 461 A4 pages and a sign-off on the last page. Typecheck, lint, build, bundle, words, permission, database lint, print and migration order passed. The first migration suite had one audit-count mismatch. After accounting for 57 new audit entries the targeted seed test passed. The desktop overlap detector needed to account for partially scrolled text. Four focused helper cases passed after the fix. No claim that an older signed paper was independently compared. Human review and visual approval remain pending.

## Resume from a fresh checkout

1. Fetch origin/main and check for docs/erp/prompt-log/ERP-017.md on it. If missing, finish integrating erp/ERP-017 with the latest main, check for code changes since the passing commit, rerun affected checks and merge with --no-ff. Verify pushed main, fresh migration and the unit job. If present, go directly to step 3. Read AGENTS.md and docs/erp/NAMES_MAP.md first.
2. To repeat ERP-017 checks, use Node 24 and an empty disposable test database. Environment names include NODE_ENV, ERP_ENV, DATABASE_PATH, ERP_DEMO_SEED, DEMO_PASSWORD and PORT. Supply values locally only. Keep the module filter in place.

```sh
npm ci
npm run erp:migration-order
npm run migrate
npm run seed:demo
npm run seed:demo
npm run erp:db-check
npm run erp:migration-check
npm run test:unit
npm run lint
npm run typecheck
npm run build
npm run erp:bundle-budget
npm run erp:permission-audit
npm run erp:db-lint
npm run erp:print-check
npm run erp:words-check
npx playwright test e2e/words-correct.spec.js
npm run erp:words-fit -- --module=settings/words
npx playwright test e2e/compact-layout.spec.js e2e/shell-visual.spec.js
npm run dev
```

3. Once origin/main has that report, follow 003-ERP-065.zip on erp/ERP-065. Extend existing procurement and subcontract records with WORK RFQs, quotes, budget and client comparisons, registration and budget gates, the approval protocol, PDF, demo RFQ-0036/37 and CS-0023/24, mobile and desktop checks. Use the owner’s ZIP for exact requirements and mockup.

## Current task · ERP-065

ERP-017 merged into GitHub main at 60d5fa0a679c5bdfb1e27a649451677e02db0243. Remote SHA, report and fresh database check verified. [Post-merge checks](https://github.com/sahaainfra/CLS_IPMs/actions/runs/51954508656) started. The new working branch is erp/ERP-065. This section supersedes the earlier next step. See docs/erp/prompt-log/ERP-065.progress.md for completed work and pending checks. Run git diff --name-status 60d5fa0a...HEAD for the exact changed files. Use git ls-remote origin refs/heads/erp/ERP-065 refs/heads/main to confirm current tips. No full runs until expressly instructed.

### ERP-065 server checkpoint

The database and server implementation is on erp/ERP-065. See the progress log for test counts. Resume with the UI under src/client/modules/ctr, routing and Work tabs on both procurement lists. Then verify the tests in tests/ctr-work-rfq.test.js and e2e/ctr-work-comparison.spec.js, language catalogue, all standing checks and report. The implementation uses the existing CTR_WORK_CS approval and real quotations. For the exact server files run git diff --name-status 60d5fa0a...HEAD. No production migration or deployment has been performed.
