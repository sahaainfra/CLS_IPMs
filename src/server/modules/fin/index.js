import { mount } from "./routes.js";
export { withFinance } from "./changes.js";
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
    "fin_subledger_checks",
    "fin_balance_confirmations",
  ],
  mount,
};
