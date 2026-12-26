# CLS Infra ERP · checkpoint 26 December 2026

Repository [sahaainfra/CLS_IPMs](https://github.com/sahaainfra/CLS_IPMs). Working branch `erp/ERP-017`. The last implementation commit is `b43ff4190cc7e876a085cdfdff6ce45541da0e05`. The newer commit containing this file is the checkpoint. Get its exact ID from `git log -1 --format=%H -- HANDOFF.md` and check the server with `git ls-remote origin refs/heads/erp/ERP-017 refs/heads/main`.

## Owner instructions

Run normal checks and merge verified work into GitHub main in sequence. **Wait for a new explicit instruction before any full run** for 001, 002 or 003. Do not schedule a restart. This includes npm test, the route check and the complete site text walk. The previous timer was stopped. If the five-hour balance is available stop development at 5% remaining, save and verify the checkpoint. If it is unavailable, checkpoint at each milestone. Never push secrets, local databases or attachments.

## State

- 001 / ERP-016 was merged at `c731257e6c45dcba1f1ef9cc4f26a16695292c61` and verified on GitHub main. [Checks passed](https://github.com/sahaainfra/CLS_IPMs/actions/runs/51949244143). See [its report](docs/erp/prompt-log/ERP-016.md). Human terminology and visual review remain open.
- 002 / ERP-017 is on the working branch only. The [progress log](docs/erp/prompt-log/ERP-017.progress.md) lists tested steps and earlier failures. No ERP-017 merge yet. Five screen captures are in `audit-reports/fresh-ui/ERP-017/`.
- 003 / ERP-065 has not started. It requires the finished ERP-017 report on origin/main. Next is the work RFQ and comparison prompt, then ERP-066. The original archives are owner attachments outside Git.

## What changed in ERP-017

- Migrations `20261226130000_word_changes` and `20261226130100_word_menu` with down scripts, database notes, flag and permission baseline. Company wording, named editors and second-person workflow, reviews, suggestions, undo, import, versioned offline lookup and exports. Server paths include `src/server/modules/core/wording/`, core routes, IAM, workflow, authorization and backup scope. Demo fixtures in `seeds/demo/`.
- Administration → Words under `src/client/modules/core/`, shared translation and validation under `src/shared/words/`, client shell, session and workbook reader, developer scripts for fitting, measuring and pulling words. Tests in `tests/words-*`, `e2e/words-*` and the page helpers. For the exact file list run `git diff --name-status c731257e...HEAD` on the branch.
- The demo wrote 85,271 rows including audit, then zero. Integrity, audit chain and 153 checksums passed. Earlier targeted service, grant, approval, live, offline, import, review, register, build, type, lint and print checks passed. The initial words check required fixes, then had 0 errors and 378 warnings. Earlier Words-only fit checks passed after a scrollport correction. The full walk has not run. The room file covers measured labels on Words only.
- The downloaded workbook contained 8,463 rows with a sign-off sheet. The first PDF exported 50 visible rows. The latest HTTP check verifies all filtered rows including live corrections. The revised PDF downloaded with 461 A4 pages and a sign-off on the last page. Typecheck, lint, build, bundle, words, permission, database lint, print and migration order passed. The first migration suite had one audit-count mismatch. After accounting for 57 new audit entries the targeted seed test passed. The desktop overlap detector needed to account for partially scrolled text. Four focused helper cases passed after the fix. Verify the entire migration and unit checks, final module-only layout checks, mobile correction flow and shell tests before merging. No claim that an older signed paper was independently compared. Human review and visual approval remain pending.

## Resume from a fresh checkout

1. Fetch both branches, switch to `erp/ERP-017`, fast-forward it from GitHub and merge origin/main without rebasing. Read AGENTS.md, docs/erp/NAMES_MAP.md and the progress log. Check GitHub Actions for the exact branch HEAD. Use Node 24, npm ci and a new, disposable test database. Use .env.example as a guide. Environment names include NODE_ENV, ERP_ENV, DATABASE_PATH, ERP_DEMO_SEED, DEMO_PASSWORD and PORT. Supply secret values locally only.
2. Run the commands below. For the fit test keep the module restriction. If the previous workspace is available, check logs under /workspace/erp17 first. Do not assume processes or those logs persist across sessions.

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

3. Verify a filtered multi-page PDF and Excel export on /#/settings/words. Fix failures on the branch. Record actual results in docs/erp/prompt-log/ERP-017.md, include “Full test: not run” and end with “Visual approval: needed (screens added)”. Remove its progress log only once the final report exists. Update this checkpoint, commit and push the branch. Fetch main again, integrate any newer work, revalidate and merge with --no-ff only when the regular checks pass. Never force push. Verify remote SHA, migrate a fresh DB and confirm the unit suite on pushed main.
4. Once origin/main has that report, follow 003-ERP-065.zip on erp/ERP-065. Extend existing procurement and subcontract records with WORK RFQs, quotes, budget and client comparisons, registration and budget gates, the approval protocol, PDF, demo RFQ-0036/37 and CS-0023/24, mobile and desktop checks. Use the owner’s ZIP for exact requirements and mockup.
