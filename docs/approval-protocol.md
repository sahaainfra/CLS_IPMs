# Company setup for approvals

These roles are provisional until Step 24. Before enabling Budget for a company, assign a Project Control Engineer (PCE) as maker and separate eligible people for each required review role in every project. Confirm project membership, budget visibility, action permissions and absence cover. Verify the queue as each reviewer and as a maker.

| Definition | Review order | Conditional steps |
| --- | --- | --- |
| BUD_BUDGET revision 3, including revisions of a budget | Project Controls Manager (PCMGR), Project Manager (PM), Finance (FIN, role ACCMGR), Project Director (PD) | Add Director (DIR) from ₹50 crore inclusive |
| BUD_CHANGE revision 4, proposed BUDREV bands | PCMGR, PM, FIN | Add PD above 2% and DIR above 5% |
| BUD_CONTINGENCY revision 3 | PM, FIN, PD | All three required |

After migration, review the definitions in the workflow administration screen. Existing company activations take precedence. Where a company has an override, create and activate a new definition through the definitions service using the table above. Preserve the definitions attached to open documents. Set the Finance deadline to 24 hours, require distinct approvers and restart maker resubmissions at the first step. Check the bands at both boundaries before rollout.

## Operating procedure

1. The maker checks the version and evidence, then submits. The workflow assigns the current task. Only an eligible current reviewer can act. The maker cannot approve.
2. Use the shared ApprovalProtocol with docType and docId to show the maker, current reviewer, deadline, decisions and history. Use server actions to determine which buttons appear.
3. Approve with an optional remark. Send back with a reason of at least five characters to the maker or a completed earlier review step. The maker edits and resubmits from the beginning. A targeted return preserves the preceding approvals and repeats review from the selected step. Rejection requires a reason and the corresponding permission.
4. Keep the history and workflow outbox for each cycle. Verify the waiting task and the returned work list after a send-back. Only final approval changes the revision in force.
5. Check print signatures against the maker, PM and Finance decisions, and the last approver. Keep pending copies marked as waiting.

For indents, purchase requests, purchase and work orders, issues, bills and payments, register a separate workflow definition and resolver per document type. Reuse the protocol with project review, Finance and higher approvals by amount. Keep assignment, validation and final posting on the server.
