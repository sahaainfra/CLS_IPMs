// What Site work tells planning, quality, the budget and Accounts. Every event is
// emitted inside the save that it belongs to.
import { defineEvent } from "../../platform/events/index.js";
const doc = ["projectId", "docId", "docNo"];
const events = {
  // action: what was done. itemVersion: a page that keeps an older one reads again.
  "workitem.changed": [
    ...doc,
    "action",
    "state",
    "holderId",
    "itemVersion",
    "day",
    "activityId",
  ],
  // gangs: who came of each subcontractor that day, from every approved paper.
  "labour.approved": [...doc, "day", "amountPaise", "firms", "gangs"],
  "dailymeasure.approved": [...doc, "day", "rowIds", "items"],
  // Rows that waited for an inspection and count now.
  "dailymeasure.counted": [...doc, "day", "items"],
  "hindrance.approved": [...doc, "cause", "from", "activityId"],
  "quantities.approved": [...doc, "revisionId"],
  "hindrance.closed": [...doc, "cause", "from", "to", "days", "activityId"],
};
for (const [name, fields] of Object.entries(events))
  defineEvent("site." + name, { module: "site", fields });
// The money steps, each once and after its approval. They wait for Accounts in
// the shared posting queue. The budget ledger listens to labour_cost and has the
// same definition, so the fields are checked in `post` and not here.
//   labour_cost         our gangs and hired labour, one for each WBS code and
//                       cost code. The budget takes it as actual cost.
//   work_done_accrual   a memo: work of a subcontractor that is measured and not
//                       billed. The bill takes it back with a negative one.
//   hindrance_claim     a memo: idle labour and plant of a client's hindrance.
export const postings = [
  "labour_cost",
  "work_done_accrual",
  "hindrance_claim",
].map((name) => "site.post." + name);
for (const name of postings) defineEvent(name, { module: "site", money: true });
