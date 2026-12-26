import { say } from "./words/say.js";
export const operations = [
  ["equipment", "Machine Master", "plant.register.view", "ff.plant.p1702"],
  ["equipment/new", "New machine", "plant.machine.create", "ff.plant.p1702"],
  [
    "requisitions",
    "Equipment Requisitions",
    "plant.register.view",
    "ff.plant.p1702",
  ],
  [
    "requisitions/new",
    "New Equipment Requisition",
    "plant.machine.create",
    "ff.plant.p1702",
  ],
  [
    "allocations",
    "Equipment Allocations",
    "plant.allocation.view",
    "ff.plant.p1702",
  ],
  [
    "allocations/new",
    "New Allocation",
    "plant.machine.create",
    "ff.plant.p1702",
  ],
  [
    "gantt",
    "Equipment Availability Gantt",
    "plant.allocation.view",
    "ff.plant.p1702",
  ],
  ["log-entry", "Daily Equipment Log", "plant.log.create", "ff.plant.p1703"],
  ["logs", "Equipment Log Books", "plant.register.view", "ff.plant.p1703"],
  [
    "log-verification",
    "Log Verification",
    "plant.log.approve",
    "ff.plant.p1703",
  ],
  [
    "utilisation",
    "Utilisation and Availability",
    "plant.register.view",
    "ff.plant.p1703",
  ],
  ["fuel-issue", "Fuel Issue", "plant.log.create", "ff.plant.p1704"],
  ["fuel-dip", "Tank Dip Entry", "plant.log.create", "ff.plant.p1704"],
  ["fuel-issues", "Fuel Issues", "plant.fuel.report", "ff.plant.p1704"],
  ["fuel-tanks", "Fuel Stores", "plant.fuel.report", "ff.plant.p1704"],
  ["fuel-reports", "Fuel Reports", "plant.fuel.report", "ff.plant.p1704"],
  ["fuel-anomalies", "Fuel Anomalies", "plant.fuel.report", "ff.plant.p1704"],
].map(([key, label, permission, flag]) => ({
  key,
  label,
  te: say("te", label),
  hi: say("hi", label),
  permission,
  flag,
  path: "/plant/" + key,
}));
export const operation = (key) => operations.find((p) => p.key === key);
export const forms = {
  equipment: "equipment/new",
  requisitions: "requisitions/new",
  allocations: "allocations/new",
  logs: "log-entry",
  "fuel-issue": "fuel-issue",
  "fuel-dip": "fuel-dip",
};
export const formKind = (key) =>
  Object.keys(forms).find((k) => forms[k] === key);
