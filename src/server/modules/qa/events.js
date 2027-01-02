// What Quality tells the work desk, the pour, the plant, the bills, the budget and
// Accounts. Every event is emitted inside the save that it belongs to.
import { defineEvent, emit } from "../../platform/events/index.js";
import { today } from "../updates/store.js";
const doc = ["projectId", "docId", "docNo"];
const events = {
  // urgent: raised later than the notice of the project; its reason is on it.
  "rfi.raised": [...doc, "pointType", "requestedFor", "urgent"],
  // One event for each decision, and one more when the client's witness signs.
  // elements: what the decision is about, [] for the whole place. cleared: those of
  // them where the next work may start. holdLifted: every element of the request is
  // cleared. final: nothing of this attempt is open any more.
  "rfi.decided": [...doc, "result", "pointType", "holdLifted", "ncrId", "elements", "cleared", "final"],
  "pourcard.released": [...doc, "requisitionId"],
  "pourcard.poured": [...doc, "volumeMilli", "ticketsReceived", "ticketsRejected", "cubeSets"],
};
for (const [name, fields] of Object.entries(events))
  defineEvent("qa." + name, { module: "qa", fields });
// The NCR events are older; Subcontracts and Client billing listen to them.
for (const name of ["raised", "rectified", "concession_approved", "closed"])
  defineEvent("qa.ncr." + name, { module: "qa", fields: ["projectId", "docNo"] });
// The money steps, each once. They wait for Accounts in the shared posting queue.
//   ncr_rework_cost           our own cost of a repair, after the closure of the
//                             NCR. The budget ledger takes it as actual cost.
//   ncr_backcharge            a memo that names the debit note. The recovery
//                             itself posts once, through Subcontracts.
//   plant_concrete_rejection  a load refused at the pour: from the project to the
//                             loss of the plant, at the cost of its batch
//   testing_accrual           a memo of a laboratory test that is done and not
//                             billed. The accruals of the month (ERP-182) write it
//   supplier_rejection        a memo for a debit note to the supplier
export const postings = [
  "ncr_rework_cost",
  "ncr_backcharge",
  "plant_concrete_rejection",
  "testing_accrual",
  "supplier_rejection",
].map((name) => "qa.post." + name);
for (const name of postings) defineEvent(name, { module: "qa", money: true });
// { type, id, number } names the record. part tells the postings of one record
// apart, so that a repeated step never posts twice.
export function post(g, name, { type, id, number, part = "", ...fields }) {
  emit(g.deps, g.actor, "qa.post." + name, {
    projectId: g.projectId,
    docType: type,
    docId: id,
    docNo: number,
    eventId: ["qa", name, id, part].filter(Boolean).join(":"),
    postingDate: today(g.deps),
    ...fields,
  });
}
export const tell = (g, name, row, fields = {}) =>
  emit(g.deps, g.actor, "qa." + name, {
    projectId: g.projectId,
    docId: row.id,
    docNo: row.reference,
    ...fields,
  });
