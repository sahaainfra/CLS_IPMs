import { say } from "./words/say.js";
export const fleetPages = [
  [
    "pm-schedule",
    "PM Schedule",
    "plant.register.view",
    "ff.plant.p1705",
    "MPS",
  ],
  ["job-cards", "Job Cards", "plant.register.view", "ff.plant.p1705", "MJC"],
  [
    "hire-agreements",
    "Hire Agreements",
    "plant.fleet.costs",
    "ff.plant.p1706",
    "MHA",
  ],
  ["hire-bill", "Rent draft", "plant.fleet.costs", "ff.plant.p1706", "MHB"],
  [
    "hire-comparison",
    "Hire Cost vs Owned Cost",
    "plant.fleet.costs",
    "ff.plant.p1706",
    "",
  ],
  [
    "fleet-tower",
    "Fleet Control Tower",
    "plant.register.view",
    "ff.plant.p1707",
    "",
  ],
  [
    "owning-cost",
    "Owning and Operating Cost",
    "plant.fleet.costs",
    "ff.plant.p1707",
    "MOC",
  ],
  [
    "replacement",
    "Replacement Candidates",
    "plant.fleet.costs",
    "ff.plant.p1707",
    "",
  ],
  [
    "capacity",
    "Resource Capacity Heat-map",
    "plant.allocation.view",
    "ff.plant.p1707",
    "",
  ],
  [
    "shortage-surplus",
    "Shortage and Surplus",
    "plant.allocation.view",
    "ff.plant.p1707",
    "",
  ],
  [
    "resource-plans",
    "Resource Plan Scenario",
    "plant.allocation.view",
    "ff.plant.p1707",
    "MRP",
  ],
].map(([key, label, permission, flag, series]) => ({
  key,
  label,
  te: say("te", label),
  hi: say("hi", label),
  permission,
  flag,
  series,
  path: "/plant/" + key,
}));
export const fleetPage = (k) => fleetPages.find((p) => p.key === k);
export const fleetReports = Object.fromEntries(
  fleetPages
    .filter((p) => !p.series || ["owning-cost", "hire-bill"].includes(p.key))
    .map((p) => ["plant-" + p.key, p.permission]),
);
export const equipmentLink = (project, id, tab = "details") =>
  "/plant/equipment?" + new URLSearchParams({ project, id, tab });
