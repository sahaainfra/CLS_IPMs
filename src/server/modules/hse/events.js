// What Safety tells the other modules and Accounts. Every event is emitted inside
// the save that it belongs to.
import { defineEvent, emit } from "../../platform/events/index.js";
import { today } from "../updates/store.js";
const doc = ["projectId", "docId", "docNo"];
const events = {
  // urgent: asked for later than the notice of the project.
  "permit.requested": [...doc, "permitType", "urgent"],
  "permit.decided": [...doc, "permitType", "state"],
  "permit.suspended": [...doc, "permitType", "reason"],
  "permit.closed": [...doc, "permitType"],
  "observation.closed": doc,
  // Subcontracts makes its draft debit note of kind SAFETY_PENALTY from this.
  "penalty.approved": ["projectId", "docNo"],
  "incident.reported": [...doc, "kind"],
  "incident.closed": [...doc, "kind"],
  // The work at the place may go on after a lost-time injury.
  "incident.lifted": [...doc, "kind"],
};
for (const [name, fields] of Object.entries(events))
  defineEvent("hse." + name, { module: "hse", fields });
// The money steps, each once. They wait for Accounts in the shared posting queue.
//   penalty_recovery             a memo that names the debit note. The recovery
//                                itself posts once, through Subcontracts.
//   client_penalty               the client's penalty on us: cost of poor safety
//   ppe_recovery                 a memo of the material recovery (ERP-120)
//   incident_cost                what an incident cost us: cost of poor safety
//   safety_arrangement_recovery  a memo of the debit note for what we arranged at
//                                a subcontractor's default (ERP-122)
export const postings = [
  "penalty_recovery",
  "client_penalty",
  "ppe_recovery",
  "incident_cost",
  "safety_arrangement_recovery",
].map((name) => "hse.post." + name);
for (const name of postings) defineEvent(name, { module: "hse", money: true });
// { type, id, number } names the record. Its event id never posts twice.
export const post = (g, name, { type, id, number, ...fields }) =>
  emit(g.deps, g.actor, "hse.post." + name, {
    projectId: g.projectId,
    docType: type,
    docId: id,
    docNo: number,
    eventId: ["hse", name, id].join(":"),
    postingDate: today(g.deps),
    ...fields,
  });
export const tell = (g, name, row, fields = {}) =>
  emit(g.deps, g.actor, "hse." + name, {
    projectId: g.projectId,
    docId: row.id,
    docNo: row.reference,
    ...fields,
  });
