import { mount } from "./routes.js";
import { withFinance as withMasters } from "./changes.js";
import { centreResolvers } from "./centres/transfers.js";
import { mountCentres } from "./centres/routes.js";
// The papers of Accounts beside the change request of its masters.
export const withFinance = (input) => {
  const deps = withMasters(input);
  return {
    ...deps,
    workflowResolvers: { ...deps.workflowResolvers, ...centreResolvers(deps) },
  };
};
export const fin = {
  code: "fin",
  routePrefix: "/fin",
  tables: [
    "fin_accounts",
    "fin_dimension_rules",
    "fin_cost_heads",
    "fin_cost_codes",
    "fin_category_mappings",
    "fin_bank_accounts",
    "fin_gst_settings",
    "fin_posting_rules",
    "fin_wbs_costcode_rules",
    "fin_changes",
    "fin_change_items",
    "fin_options",
    "fin_journals",
    "fin_journal_lines",
    "fin_posting_log",
    "fin_replays",
    "fin_machine_charges",
    "fin_centre_transfers",
  ],
  mount(api, deps) {
    mount(api, deps);
    mountCentres(api, deps);
  },
};
