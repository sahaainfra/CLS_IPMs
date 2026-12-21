import "./close.js";
import { mount } from "./routes.js";
export { withRmc } from "./service.js";
export const rmc = {
  code: "rmc",
  routePrefix: "/rmc",
  tables: ["rmc_pours", "rmc_batches", "rmc_tickets"],
  mount,
};
