import { say } from "./words/say.js";
export const pages = [
  ["control", "Plant control room", "rmc.requisition.view", "ff.rmc.p2002"],
  ["plants", "Batching Plants", "rmc.register.view", "ff.rmc.p2003"],
  ["mix-designs", "Mix Designs", "rmc.register.view", "ff.rmc.p2003"],
  [
    "requisitions",
    "Concrete Requisitions",
    "rmc.requisition.view",
    "ff.rmc.p2002",
  ],
  ["production", "Production Schedule", "rmc.register.view", "ff.rmc.p2003"],
  ["batches", "Batch Records", "rmc.register.view", "ff.rmc.p2002"],
  ["delivery-tickets", "Delivery Tickets", "rmc.register.view", "ff.rmc.p2002"],
  ["receipt", "Ticket Receipt at Site", "rmc.ticket.view", "ff.rmc.p2005"],
  [
    "consumption",
    "Theoretical vs Actual Consumption",
    "rmc.consumption.view",
    "ff.rmc.p2002",
  ],
  ["costing", "Batching Plant Costing", "rmc.cost.view", "ff.rmc.p2004"],
  ["cost-report", "Cost per m³ by Grade", "rmc.cost.view", "ff.rmc.p2004"],
  [
    "transfer-rates",
    "Internal Transfer Rates",
    "rmc.cost.view",
    "ff.rmc.p2004",
  ],
].map(([key, label, permission, flag]) => ({
  key,
  label,
  te: say("te", label),
  hi: say("hi", label),
  permission,
  flag,
  path: "/rmc/" + key,
}));
export const pageFor = (k) => pages.find((p) => p.key === k);
export const materials = {
  cement: "Cement",
  stone20: "20 mm",
  stone10: "10 mm",
  sand: "M-sand",
  admixture: "Admixture",
  water: "Water",
};
export const rmcReports = Object.fromEntries(
  pages.map((p) => ["rmc-" + p.key, p.permission]),
);
