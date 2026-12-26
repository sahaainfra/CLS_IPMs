# ERP-065 resumed

The owner resumed ERP-065 with ordinary checks and targeted tests only. Full runs remain on hold. The comparison screen, procurement tabs and catalogue are mounted. Fresh migration, repeat seed, database integrity, lint, typecheck, build, bundle and words checks passed. The desktop fixture and corrected tablet and phone layouts passed in separate runs. Still pending are the server review, PDF corrections, final checks, evidence and merge. The original handoff follows for reference.

Second checkpoint. All 33 targeted procurement and work-package tests passed. The unit job found two failures in budget generation. Both budget tests passed after retaining the signed baseline source. The work PDFs have been checked visually and the margin now corresponds to each offer. Pending final checks, evidence and merge.

Third checkpoint. The project BOQ report now includes unmapped native lines alongside work items. Its regression test passed. All 66 migration checks passed, as did the print, permission and database audits. The corrected code still needs a fresh unit result and the targeted browser checks.

# CLS Infra ERP handoff · 26 December 2026

**Paused at the owner's request.** No new development until the owner resumes. Do not merge ERP-065 yet. The owner has separately deferred full runs for 001, 002 and 003. Wait for an explicit new instruction before running npm test, npm run erp:route-check or a whole-site text walk. No restart timer is intended. Only ordinary checks and targeted tests are authorized for the next resumed work. Merge verified work into main after it passes.

## GitHub state

Repository [sahaainfra/CLS_IPMs](https://github.com/sahaainfra/CLS_IPMs). Resume on [erp/ERP-065](https://github.com/sahaainfra/CLS_IPMs/tree/erp/ERP-065). The working branch is separate from [main](https://github.com/sahaainfra/CLS_IPMs/tree/main).

| Prompt | Commit | Verified state at handoff |
|---|---|---|
| 001 / ERP-016 | c731257e6c45dcba1f1ef9cc4f26a16695292c61 | Merged and pushed. [Main checks passed](https://github.com/sahaainfra/CLS_IPMs/actions/runs/51949244143). |
| 002 / ERP-017 | 60d5fa0a679c5bdfb1e27a649451677e02db0243 | Merged and pushed. This was the remote main tip. Report and fresh migration verified. |
| 003 / ERP-065 | 49a35f2da949a2d79baeb4dd0517d5406cf5f99e | Schema and navigation, pushed. |
| 003 / ERP-065 | d4afab3c18683ee03f799e6b690b2d00e311e0d6 | Server, fixtures and tests, pushed. |
| 003 / ERP-065 | c3b0609cac621dad9e7cbbf2c64cbb0ad088c3e1 | Last source commit. Unmounted UI draft preserved intentionally. The handoff commit includes it in its history. |

The handoff commit follows the last source commit. Its own SHA is available with `git log -1 --format=%H -- HANDOFF.md`. Verify it against GitHub using the commands below. This handoff covers the three latest prompts, without assuming completion of earlier prompts from their numbers.

The Codex five-hour balance could not be fetched through the account rate-limits API. No percentage or automatic 5% stop was verified. The owner requested periodic GitHub checkpoints as fallback. In the next session update this file and push after each tested part. If a five-hour meter becomes available, stop development at 5% remaining, checkpoint, verify remote IDs and merge only fully verified work.

## Resume here

1. Fetch the branch and confirm the ERP-017 report exists on origin/main. Read AGENTS.md, docs/erp/NAMES_MAP.md, docs/erp/CLS_FULLSTACK_RULES.md and [the progress log](docs/erp/prompt-log/ERP-065.progress.md). Integrate any newer origin/main without rebasing. Keep the existing branch and both sides of any changes.
2. **First coding step** is to complete the missing Comparison component in src/client/modules/ctr/WorkPackages.jsx and create its missing workPackages.css. This file is deliberately unmounted. It imports a missing stylesheet and references the as-yet undefined Comparison. The current draft alone will not render. It contains an untested list, project selector, BOQ/WBS and trade selection, request, attachment panel and quote forms. Format it, remove unused imports, and fix lint and types before mounting. Do not discard it.
3. Register /ctr/work-rfqs in src/client/modules/ctr/index.js with ctr.workorder.view and ff.ctr.p1705. Add the Work tab to both procurement lists, Rfqs.jsx and Comparisons.jsx, using the server workEnabled field. Preserve existing material flows. The draft uses q=rfqs, q=new or q=comparisons plus id and project. Wire deep links and verify feature-off and unauthorized behavior on the real server.
4. Add English, Telugu and Hindi entries using the shared word catalogue. Use compact workdesk components. Desktop comparison should show scope and a quote matrix with rate and rank per firm, quantities, budget and client rates, margins and technical points. Pair it with the budget gate, chosen firm, reason, submit, PrintSheet and ApprovalProtocol. For phones use one compact card, line rows, lowest, budget, margin and Show all quotes. Use the protocol's sticky Approve and Send back controls. Show negative margin in red with the words. Show Not quoted for missing offers. Format Indian money with paise, quantities with three decimals and unit, dates such as 18 Dec 2026 and percentages with up to two decimals. Keep figures together.
5. Add e2e/ctr-work-comparison.spec.js using the isolated demo fixture. Open CS-0023, check 16.32% and the registration hold. In the isolated fixture complete SCR-0005 through the real Finance workflow as lakshmi.v, then submit as sunil.t and verify Anil M is waiting. Check approved CS-0024 on a phone with NH44-B access. Use everySize, noOverflow, bigEnough and noCutText at 360, 390, 768 and 1280 px in both densities. Inspect screenshots and the actual work PDF. Save 360 and 1280 evidence under audit-reports/fresh-ui/ERP-065.
6. Recheck package authorization, budget revisions and gate words, status and expiry handling, cost hiding, replay, missing quotes and project isolation. Review the current interpretation of a non-lowest choice as a higher total for the whole package. Confirm whether reason enforcement is also needed per line. Verify demo-only placeholder zero manpower/mobilisation and timing against the owner’s sample. No production data was changed. The supplied mockup and archive are not committed. The original is 003-ERP-065.zip, containing 17-sub-cs-web.png. The functional acceptance details below enable continuation even without the attachment.
7. Finish standard checks on the latest branch, correct failures, write docs/erp/prompt-log/ERP-065.md, remove its progress file only then, update HANDOFF.md, commit and push. The report should cover tables, migration, routes, files, test results, demo figures and screenshots, state “Full test: not run” if still held, and end with “Visual approval: pending with the owner”. Fetch main again and recheck any changes. Merge with --no-ff only when verified. Never force-push. Verify main on GitHub and check the fresh migration and unit job on the pushed merge. Next prompt after ERP-065 is **ERP-066 / 199, work orders with budget gate**. It has not started.

## Server and acceptance details

- Existing procurement tables and RFQ/CS series are reused. Migration 20261226133500_work_rfqs adds JSON fields to proc_rfqs, proc_rfq_lines, proc_quotes, proc_comparisons and bud_lines, plus a menu entry. No new table. The down migration drops those fields and should only be tested on a disposable database.
- GET /api/v1/proc/rfqs and /proc/comparisons with kind=WORK. GET /proc/rfqs/start with kind=WORK and projectId supplies live BOQ, budget choices and firms. POST /proc/rfqs with kind WORK, then GET /proc/rfqs/:id and POST its /send, /quotes, /close and /comparison routes. GET and PATCH /proc/comparisons/:id, POST /submit, GET /pdf. The test file demonstrates exact payloads, including amounts in paise, quantities in thousandths and PATCH version. GET /ctr/subcontractors and POST /bud/check are existing shared routes. The internal WO preview uses the ledger gate without posting a commitment.
- Only Approved or Submitted firms of the selected project and trade may receive requests. Require Approved for submission. Pending registration, blocked over-budget and missing-budget choices must return 409. Show waiting for a revision if the gate returns it. Choices above the lowest complete package require at least ten characters of reason. Project permissions are ctr.workorder.view and ctr.statement.view for financial detail, plus the existing procurement action rights. Recheck that private costs never appear through other routes, approval cards or PDFs.
- CTR_WORK_CS checks Commercial Manager, Procurement Manager, PM and Finance. PD starts at ₹25 lakh and Director at ₹5 crore or any negative line margin. Do not replace the protocol with client-only approval.
- Lakeview RFQ-0036 / CS-0023, LVR-A.06.003, wiring for 120 flats. The three demo BOQ components use 4,800 points, 1,200 power points and 120 distribution boards. Sri Sai rates ₹650, ₹980, ₹4,700. Vijaya ₹690, ₹1,010, ₹4,900. Bharat ₹720, ₹1,050, ₹5,200. Client ₹790, ₹1,150, ₹5,300. Expected selected ₹48,60,000 against ₹52,00,000, usage 93.46%, client ₹58,08,000, margin ₹9,48,000 or 16.32%. Draft waiting for SCR-0005 with Lakshmi V. Demo numbering reserves RFQ-0035 and CS-0022. The expected next free numbers are RFQ-0038 and CS-0025.
- NH-44 RFQ-0037 / CS-0024, NH44-B.05.003, 72 girders at ₹1,15,000 vs ₹1,23,000. Lowest ₹82,80,000. EPC has no client rate. Approved 10 Dec 2026. Existing budget rate ₹1,33,333.33 times 72 produces ₹95,99,999.76, 24 paise under the rounded ₹96,00,000 sample. Preserve ledger arithmetic.

## Results at the pause

- ERP-016 had 973 passing units. [Report](docs/erp/prompt-log/ERP-016.md). ERP-017 [branch checks](https://github.com/sahaainfra/CLS_IPMs/actions/runs/51953129986) passed including test:unit. The migration suite passed 66 tests after correcting a demo audit count. All six shell checks, six correction/register cases and 15 module-only fit tests passed. Reviewed an 8,463-row workbook and 461-page PDF. Coverage of measured labels is limited to the Words page and its visible controls. The existing 378 wording warnings, owner visual review and signed-paper comparison are still open. [ERP-017 report](docs/erp/prompt-log/ERP-017.md).
- ERP-017 post-merge empty migration and integrity passed with 153 checksums. [Main Actions](https://github.com/sahaainfra/CLS_IPMs/actions/runs/51954508656) was still running when checked. A local duplicate unit run was also in progress. Check the live record before claiming success.
- ERP-065 migration order, fresh migration, database checks, lint of the database and permission audit passed. Demo seed wrote 85,525 rows including audit, then zero. 154 checksums and one company audit chain verified. Targeted test runs passed 1, then 15, then 18 cases with zero failures. Counts overlap. These included real RFQ and comparison requests, registration and budget holds, negative-margin escalation and PDF responses. The HTTP PDF test checked the PDF marker, not visual output.
- ERP-065 migration tests were running at pause. No final result claimed. The most recent list visibility changes and incomplete UI require retesting. Whole-project lint, typecheck, build, unit, print, translation and browser checks for the final ERP-065 state have no verified pass. No UI screenshots for ERP-065 yet. GitHub may cancel obsolete branch runs when a new checkpoint is pushed. Check the exact commit. **Full test: not run** for this handoff.
- In this workspace the first npm ci on ERP-065 failed because the default npm cache directory was not writable. An identical package-lock.json was confirmed and the installed dependency tree was copied from the adjacent verified worktree. npm ls completed. In a fresh checkout use a writable npm cache. The local logs in /workspace/erp65 and /workspace/erp17 may not persist.

## Commands for an authorized new session

Use Node 24. Start in a fresh clone or fetch in an existing clean checkout. Use the environment names NODE_ENV, ERP_ENV, DATABASE_PATH, PORT, ERP_DEMO_SEED, DEMO_PASSWORD and npm_config_cache as needed. Keep values local. Use a fresh disposable test database. The seed is for test or development only.

```sh
git clone https://github.com/sahaainfra/CLS_IPMs.git
cd CLS_IPMs
git fetch origin
git switch erp/ERP-065
git status -sb
git log -4 --oneline
git ls-remote origin refs/heads/erp/ERP-065 refs/heads/main
git cat-file -e origin/main:docs/erp/prompt-log/ERP-017.md
git diff --name-status 60d5fa0a...HEAD
git merge --no-edit origin/main
npm ci --cache "$(mktemp -d)"
npm run erp:migration-order
npm run migrate
npm run seed:demo
npm run seed:demo
npm run erp:db-check
npm run dev
```

After finishing the UI, use a second terminal for checks with a separate disposable database if required. Run the named browser test only after creating it.

```sh
node --test tests/ctr-work-rfq.test.js tests/proc-rfq.test.js tests/proc-comparison.test.js tests/proc-foundation.test.js tests/proc-home.test.js
npm run erp:migration-check
npm run test:unit
npm run lint
npm run typecheck
npm run build
npm run erp:words-check
npm run erp:bundle-budget
npm run erp:permission-audit
npm run erp:db-lint
npm run erp:db-check
npm run erp:print-check
npx playwright test e2e/ctr-work-comparison.spec.js
npx playwright test e2e/compact-layout.spec.js e2e/shell-visual.spec.js
git diff --check origin/main
```

## Changed files on ERP-065 relative to main

```text
HANDOFF.md
docs/erp/DB_CHANGES.md
docs/erp/FLAGS.md
docs/erp/prompt-log/ERP-065.progress.md
migrations/20261226133500_work_rfqs.down.sql
migrations/20261226133500_work_rfqs.up.sql
seeds/demo/index.js
seeds/demo/workRfqs.js
src/client/modules/ctr/WorkPackages.jsx
src/server/modules/core/reports.js
src/server/modules/ctr/index.js
src/server/modules/proc/comparisons.js
src/server/modules/proc/home.js
src/server/modules/proc/index.js
src/server/modules/proc/orders.js
src/server/modules/proc/rfqs.js
src/server/modules/proc/routes.js
src/server/modules/proc/workComparisons.js
src/server/modules/proc/workRfqs.js
tests/ctr-work-rfq.test.js
tests/foundation-start.test.js
tests/proc-comparison.test.js
tests/proc-foundation.test.js
```
