import "./documents.js";
import { withFinance as withMasters } from "./changes.js";
import { mount } from "./routes.js";
import { payableFiles, payableResolvers } from "./apFlow.js";
import { mountPayables } from "./apRoutes.js";
import { mountBooks } from "./books/routes.js";
import { voucherFiles, voucherResolvers } from "./books/vouchers.js";
export const withFinance = (input) => {
  const deps = withMasters(input);
  return {
    ...deps,
    fileResolvers: { ...deps.fileResolvers, ...payableFiles(deps), ...voucherFiles(deps) },
    workflowResolvers: {
      ...deps.workflowResolvers,
      ...payableResolvers(deps),
      ...voucherResolvers(deps),
    },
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
    "fin_doc_links",
    "fin_ap_bills",
    "fin_ap_bill_lines",
    "fin_ap_debit_notes",
    "fin_ap_tds",
    "fin_vouchers",
    "fin_voucher_lines",
  ],
  mount(api, deps) {
    mount(api, deps);
    mountPayables(api, deps);
    mountBooks(api, deps);
  },
};
