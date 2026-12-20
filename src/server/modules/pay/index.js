import { mount } from "./routes.js";
export const pay = {
  code: "pay",
  routePrefix: "/pay",
  tables: [
    "pay_components",
    "pay_statement_details",
    "pay_runs",
    "pay_lines",
    "hr_designation_history",
  ],
  mount,
};
