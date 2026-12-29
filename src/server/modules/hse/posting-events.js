// The events of Safety that the books wait for. A recovery from a subcontractor
// posts once, with the bill that takes its debit note.
import { awaitPostingEvent } from "../fin/posting/registry.js";
const act = "Safety approves the paper";
for (const [name, label] of [
  ["penalty_recovery", "Safety penalty recovered"],
  ["ppe_recovery", "Safety equipment recovered"],
  ["safety_arrangement_recovery", "Safety arrangement recovered"],
  ["client_penalty", "Safety penalty of the client"],
  ["safety_bonus", "Safety bonus of a subcontractor"],
  ["incident_cost", "Cost of an incident"],
])
  awaitPostingEvent("hse.post." + name, {
    module: "hse",
    step: 21,
    label,
    act,
  });
