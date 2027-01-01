// The papers of Safety in the chain of the money.
import { defineDocument } from "../fin/docLinks.js";
import {
  clientPenaltyType,
  incidentType,
  incidentView,
  observationView,
  penaltyType,
  penaltyView,
} from "../../../shared/hse.js";
const module = "hse";
defineDocument("HSE_OBSERVATION", {
  module,
  label: "Safety observation",
  table: "hse_observations",
  right: observationView,
  money: penaltyView,
  page: "/hse/observations",
  steps: { DEBIT: "REASON" },
  names: [penaltyType],
  day: (r) => r.day,
  amount: (r) => r.penalty_paise,
});
defineDocument(clientPenaltyType, {
  module,
  label: "Safety penalty of the client",
  table: "hse_client_penalties",
  right: penaltyView,
  page: "/hse/client-penalties",
  day: (r) => r.notice_on,
  done: ["ACCEPTED", "DEDUCTED"],
});
defineDocument("HSE_INCIDENT", {
  module,
  label: "Incident",
  table: "hse_incidents",
  right: incidentView,
  page: "/hse/incidents",
  names: [incidentType],
  day: (r) => r.happened_at?.slice(0, 10),
  amount: (r) => r.posted_cost_paise ?? r.cost_paise,
});
