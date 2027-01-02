// Method, path, right, answer and the status of a new record. Every part keeps
// its own list at the end of its file.
import { routes as checklists } from "./checklistSettings.js";
import { routes as checks } from "./checks.js";
import { routes as client } from "./client.js";
import { routes as gateScans } from "./gate.js";
import { routes as incidents } from "./incidents.js";
import { routes as incidentRules } from "./incidentRules.js";
import { routes as induction } from "./induction.js";
import { routes as inspections } from "./inspections.js";
import { routes as labour } from "./labourDocuments.js";
import { routes as settings } from "./options.js";
import { routes as gate } from "./permitGate.js";
import { routes as permitBoard } from "./permitBoard.js";
import { routes as permitWork } from "./permitWork.js";
import { routes as permits } from "./permits.js";
import { routes as types } from "./permitTypes.js";
import { routes as arrangements } from "./arrangements.js";
import { routes as penaltyMonth } from "./penaltyMonth.js";
import { routes as penaltyRules } from "./penaltyRules.js";
import { routes as warnings } from "./warnings.js";
import { routes as jsa } from "./jsa.js";
import { routes as needs } from "./needList.js";
import { routes as risk } from "./risk.js";
import { routes as talks } from "./talks.js";
import { routes as violations } from "./violations.js";
import { routes as register } from "./workerRegister.js";
import { routes as workers } from "./workers.js";
import { routes as ppe } from "./ppe.js";
import { routes as kits } from "./ppeKits.js";
export const hseRoutes = [
  ...settings,
  ...risk,
  ...jsa,
  ...needs,
  ...types,
  ...register,
  ...workers,
  ...gateScans,
  ...induction,
  ...talks,
  ...labour,
  ...permitBoard,
  ...permitWork,
  ...permits,
  ...gate,
  ...checks,
  ...checklists,
  ...inspections,
  ...violations,
  ...penaltyRules,
  ...penaltyMonth,
  ...warnings,
  ...arrangements,
  ...incidents,
  ...incidentRules,
  ...client,
  ...kits,
  ...ppe,
];
