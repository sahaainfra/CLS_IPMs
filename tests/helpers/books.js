import { actor, db } from "./catchup.js";
import { all, key, moment, row } from "./receipts.js";
import { queuePosting } from "../../src/server/platform/events/index.js";
import {
  createChange,
  withFinance,
} from "../../src/server/modules/fin/changes.js";
import { postWaiting } from "../../src/server/modules/fin/engine.js";
import { defaultsRequest } from "../../src/server/modules/fin/ruleDefaults.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { repository } from "../../src/server/platform/workflow/repository.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
// The books of a test: the first rules approved, papers sent by the events of
// their modules, and the journals as [account, side, paise].
export const now = withFinance(moment("2026-12-18T05:10Z")),
  system = { companyId: "CLS", userId: "system" },
  books = () => store(now, system);
export function decide(who, id, action = "approve") {
  const f = workflow(now),
    { taskId } = f.protocol(actor(who), { docType: "FMC_CHANGE", docId: id });
  f.transition(
    actor(who),
    taskId,
    "act",
    { action, comment: "Checked" },
    key(),
  );
}
export function agreed(change) {
  decide("lakshmi.v", change.id);
  decide("suresh.b", change.id);
  return change;
}
export const ask = (body, who = "naveen.k") =>
  createChange(now, actor(who), body, key());
export const openBooks = (starts = {}) =>
  agreed(
    ask(
      defaultsRequest(
        now,
        actor("naveen.k"),
        { from: "2026-04-01", reason: "The first rules" },
        starts,
      ),
    ),
  );
export const run = (options) => postWaiting(now, system, options);
// A paper of a module in the queue, with the event that it came by. The other
// listeners of the event, such as the budget, are not part of these tests.
export function sent(event, { by = "lakshmi.v", ...payload }) {
  const person = actor(by),
    doc = {
      projectId: "LVR-A",
      docType: "TEST",
      docId: "paper-" + event,
      docNo: "T-1",
      postingDate: "2026-12-10",
      taxSplit: {},
      ...payload,
    };
  return atomic(db, () => {
    const { id: eventId } = repository(db).insert(
      "outbox",
      person,
      "2026-12-18T05:00:00Z",
      { event, payload: JSON.stringify(doc) },
    );
    queuePosting(now, person, {
      ...doc,
      eventId,
      module: event.split(".")[0],
      eventName: event,
    });
    return row("SELECT * FROM core_posting_queue WHERE event_id=?", eventId);
  });
}
export const queueRow = (id) =>
  row("SELECT * FROM core_posting_queue WHERE id=?", id);
export const logRow = (id) =>
  row("SELECT * FROM fin_posting_log WHERE queue_id=?", id);
export const linesOf = (journalId) =>
  all(
    "SELECT a.code account,l.* FROM fin_journal_lines l JOIN fin_accounts a ON a.id=l.account_id WHERE l.journal_id=? ORDER BY l.line_no",
    journalId,
  );
export const entry = (journalId) =>
  linesOf(journalId).map((l) => [
    l.account,
    l.debit_paise ? "Dr" : "Cr",
    l.debit_paise || l.credit_paise,
  ]);
