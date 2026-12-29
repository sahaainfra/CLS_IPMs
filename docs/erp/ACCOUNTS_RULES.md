# The rules of the books (Accounts, Step 23)

One book for every module. Every later prompt of Accounts holds to these rules, and its tests check them. The page Accounts settings (`/finance/settings/accounts`) shows the health of five of them from `GET /api/v1/fin/rules/health`.

| Rule | What it says | How it is checked |
| --- | --- | --- |
| 1. Posted once | Every approved money step of every module enters the books once, by the posting engine: one journal for one paper. Accounts never types a figure that a module holds. A correction goes back to the module (a revision, a debit note, a credit note) or is a reversal | `POSTED_ONCE`: rows of `core_posting_queue` without a journal, failed and waiting. A memo makes none by design. The page Postings (`/finance/postings`) matches each module with the books |
| 2. Dimensions | Every journal line carries its dimensions (company, GSTIN, branch, project, site, WBS, cost code, cost centre, profit centre, partner, employee, machine) by the rules of its account | `checkPosting` in `postings.js` answers for one line. The posting engine asks the same rules: a mandatory dimension that is missing stops the paper, a dimension that the account does not take is not written on its line |
| 3. Party ledgers equal their control account | Clients, suppliers, subcontractors, employees, machines and banks, every day. A difference is a red word and stops the close of the month | `SUBLEDGERS`: each ledger joins with `registerSubledger` in `health.js`. Without a ledger the word is Not checked, never Passing |
| 4. Posted is never edited | A closed period takes no entry. The edit log of the books is always on and has no switch | `CLOSED_PERIOD`: entries in a closed financial year, and what was refused this month. `EDIT_LOG`: the last check of the log, and finance rows without their line in it |
| 5. Tax figures come from dated masters | Rates, limits, due dates and section numbers stand only in the dated tax masters. A settings page that uses them says who confirms them | `TAX_MASTERS`: options that are on and have no master for their figure, and parties with a TDS section that the master does not know. A test reads the code of `fin` and fails on a rate beside a tax word |

An option of Accounts is changed only by a finance change request (`FIN_MASTER`: Accounts Manager, then CFO). `PUT /api/v1/fin/settings/accounts/:key` sends that request; without a reason it is a direct change and is refused with 403. The value counts from the approval.

## How a paper enters the books

1. The module emits its event in the save of the last approval. The event waits in `core_posting_queue`.
2. Each minute the posting engine takes what waits. The reader of the module (`posting-events.js`) gives the figures of the paper with their places. The rule in force on the day of the entry says which figure goes to which account.
3. The journal is written with all its lines in one step, or the paper stands in the failed list with its reason: no rule, a figure without a line, an account, a dimension, a closed period, a party that the master does not know, or a debit that is not the credit. Nothing is guessed.
4. The database holds the journal: debit is credit, no line comes later, nobody changes or deletes it. A correction is a new event of the module, or `reverseJournal`.
5. The month close joins with `registerPeriodLock` in `journals.js`. Until then only a closed financial year is a closed period.

## Numbers of the papers

A series is made together with its paper, by the prompt that builds it, with the numbering service (`ensureSeries`) and the right that creates the paper. Old rows keep their numbers.

| Paper | Number |
| --- | --- |
| Journal, payment, receipt, contra | `JV/26-27/nnnn`, `PV/`, `RV/`, `CV/` |
| Debit note, credit note | `DN/`, `CN/` |
| Payment proposal, bank reconciliation, imprest voucher | `PRP-nnnn`, `BRS-nnnn`, `IMP-nnnn` |
| Guarantee, earnest money, advance | `GTE-nnnn`, `EMD-nnnn`, `ADV-nnnn` |
| MSME line, cost value reconciliation of a project, accrual | `MSME-nnnn`, `CVR-nn`, `ACR-nnnn` |
| Month close, audit query, balance confirmation | `CLS-yyyy-mm`, `AQ-nnnn`, `BCF-nnnn` |
