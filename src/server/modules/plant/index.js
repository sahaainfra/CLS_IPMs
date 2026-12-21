import "./close.js";
import { mount } from "./routes.js";
export { withPlant, readPlant } from "./service.js";
export const plant = {
  code: "plant",
  routePrefix: "/plant",
  tables: [
    "plant_entries",
    "plant_machines",
    "plant_records",
    "plant_weekly_use",
    "plant_checks",
    "plant_reconciliations",
  ],
  mount,
};
