import "./close.js";
import "./siteRequests.js";
import { mount } from "./routes.js";
export { withRmc } from "./service.js";
export const rmc = {
  code: "rmc",
  routePrefix: "/rmc",
  tables: [
    "rmc_plants",
    "rmc_plant_settings","rmc_cost_periods","rmc_cost_lines","rmc_machine_hours",
    "rmc_silos",
    "rmc_scales",
    "rmc_mix_designs",
    "rmc_rates",
    "rmc_pour_machines",
    "rmc_ticket_events",
    "rmc_pours",
    "rmc_batches",
    "rmc_tickets",
    "rmc_request_elements",
  ],
  mount,
};
