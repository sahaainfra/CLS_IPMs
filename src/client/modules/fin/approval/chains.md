# Finance set-up approvals pending Step 24

| Record                                                                                                                                     | Steps in order              |
| ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------- |
| Finance master change (FMC): account, dimension rule, cost head, cost code, category mapping, bank account, GST registration, posting rule | ACCMGR check → CFO          |
| Common finance master change (FMC): TDS section and form, currency and rate, bank, payment term                                            | ACCMGR check → CFO          |
| Partner bank and tax change (Step 6)                                                                                                       | ACCMGR check → CFO          |
| Budget revision with the reason COST_CODE_MAPPING                                                                                          | the budget chain of Step 12 |

The ACCMGR check is skipped with the words "maker is the Accounts Manager" when the Accounts Manager makes the change. A maker never approves an own change. A change that is sent back goes to its maker, who corrects it and sends it again (next cycle) or withdraws it with a reason.

Use the active workflow definition (`FIN_MASTER`, version 2) and the recorded maker and cycle history.
