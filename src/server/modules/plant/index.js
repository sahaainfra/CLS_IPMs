import { mount } from "./routes.js";
export { withPlant, readPlant } from "./service.js";
export const plant = {
  code: "plant",
  routePrefix: "/plant",
  tables: ["plant_machines", "plant_records"],
  mount,
};
