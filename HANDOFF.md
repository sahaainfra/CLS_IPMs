# CLS Infra ERP handoff · ERP-066

ERP-065 merged at [f9c1a2f6](https://github.com/sahaainfra/CLS_IPMs/commit/f9c1a2f64308652f2e27998a4103b43c05fde3f6). [Main checks](https://github.com/sahaainfra/CLS_IPMs/actions/runs/51964881442) passed.

The [ERP-066 report](docs/erp/prompt-log/ERP-066.md) covers subcontract work orders, issue and acceptance, gating, accounting and focused verification. See the [screen captures](audit-reports/fresh-ui/ERP-066) for owner review. The owner declined the ERP-066 full test. Keep the full test, route check and whole-site walks on hold. Use disposable databases for demo approvals. No production messages or decisions have been authorised.

Verify the final pushed branch and main SHAs using GitHub Checks and Git ancestry before advancing. The next file is `ERP-067-200-S17-06-amendments-extra-items-and-price-variation.txt`. Wait for its prompt.

## ERP-065 history

The owner resumed ERP-065 after the pause at `14e564ca`. The comparison, work RFQ flow, permissions, budget and registration checks, printing and targeted browser coverage are complete. Read the [ERP-065 report](docs/erp/prompt-log/ERP-065.md) for migration details, results and open visual review. [Screenshots](audit-reports/fresh-ui/ERP-065) include both example projects. The approved baseline and the original BOQ register remain intact alongside the additional work lines.

## Verification and merge

- ERP-016 and ERP-017 were already merged. The starting tip of `main` was `60d5fa0a`, including the [ERP-017 report](docs/erp/prompt-log/ERP-017.md).
- The initial local unit run caught three regressions. The three original tests passed on targeted reruns after the fixes. [GitHub checks at 3367bc56](https://github.com/sahaainfra/CLS_IPMs/actions/runs/51961186376) passed. Further browser, approval-cycle and layout checks are documented in the report.
- The owner authorized a non-fast-forward merge only after verification. Check the [branch checks](https://github.com/sahaainfra/CLS_IPMs/actions/workflows/checks.yml?query=branch%3Aerp%2FERP-065) and [main checks](https://github.com/sahaainfra/CLS_IPMs/actions/workflows/checks.yml?query=branch%3Amain) against the exact pushed SHAs. Use `git fetch origin` and `git merge-base --is-ancestor origin/erp/ERP-065 origin/main` to verify inclusion before considering any further merge. Never force-push.

## Standing hold

No full runs for 001 / ERP-016, 002 / ERP-017 or 003 / ERP-065 until explicitly instructed. This includes `npm test`, `npm run erp:route-check` and whole-site text walks. No timed restart. Only disposable local databases were used for the work examples. No production approval was issued.
