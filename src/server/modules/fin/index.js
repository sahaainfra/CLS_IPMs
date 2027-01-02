import "./documents.js";
import "./close.js";
import "../../../shared/words/receivables.js";
import { withFinance as withMasters } from "./changes.js";
import { mount } from "./routes.js";
import { payableFiles, payableResolvers } from "./apFlow.js";
import { mountPayables } from "./apRoutes.js";
import { centreResolvers } from "./centres/transfers.js";
import { mountCentres } from "./centres/routes.js";
import "../../../shared/words/finRetention.js";
import { mountRetention } from "./retention/routes.js";
import { mountBooks } from "./books/routes.js";
import { mountBudgetActual } from "./budgetRoutes.js";
import { guaranteeFiles, guaranteeResolvers, mountGuarantees } from "./guarantees/routes.js";
import { releaseResolvers } from "./budgetAlerts.js";
import { voucherFiles, voucherResolvers } from "./books/vouchers.js";
import { exceptionResolver } from "./cashLimit.js";
import { paymentResolver } from "./paymentRuns.js";
import { mountPayrollPlant } from "./payrollPlant.js";
import { mountAssets } from "./assets/routes.js";
import { assetResolvers } from "./assets/papers.js";
import { mountPayments } from "./paymentRoutes.js";
import { creditResolvers } from "./gst/moves.js";
import { mountGst } from "./gst/routes.js";
import { withStandIns } from "./protocol.js";
import { mountProtocol } from "./protocolRoutes.js";
import { mountStock } from "./stock/routes.js";
import { mountReceivables } from "./arRoutes.js";
import { exceptionType, runType } from "../../../shared/payments.js";
// The papers of Accounts beside the change request of its masters.
export const withFinance = (input) => {
  const deps = withMasters(input);
  return {
    ...deps,
    fileResolvers: { ...deps.fileResolvers, ...payableFiles(deps), ...voucherFiles(deps), ...guaranteeFiles(deps) },
    workflowResolvers: withStandIns(deps, {
      ...deps.workflowResolvers,
      ...payableResolvers(deps),
      ...centreResolvers(deps),
      ...voucherResolvers(deps),
      ...releaseResolvers(deps),
      ...guaranteeResolvers(deps),
      ...creditResolvers(deps),
      [runType]: paymentResolver(deps),
      [exceptionType]: exceptionResolver(deps),
      ...assetResolvers(deps),
    }),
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
    "fin_subledger_checks",
    "fin_balance_confirmations",
    "fin_machine_charges",
    "fin_centre_transfers",
    "fin_vouchers",
    "fin_voucher_lines",
    "fin_pay_limits",
    "fin_cash_cases",
    "fin_pay_runs",
    "fin_pay_lines",
    "fin_cheque_books",
    "fin_pay_critical",
    "fin_cash_entries",
    "fin_concrete_charges",
    "fin_payroll_shares",
    "fin_protocol_limits",
    "fin_sod_acceptances",
    "fin_accrual_runs",
    "fin_accruals",
    "fin_spreads",
    "fin_budget_alerts",
    "fin_budget_releases",
    "fin_asset_classes",
    "fin_tax_blocks",
    "fin_tax_openings",
    "fin_assets",
    "fin_asset_papers",
    "fin_asset_costs",
    "fin_asset_places",
    "fin_asset_months",
    "fin_asset_wear",
    "fin_asset_checks",
    "fin_guarantees",
    "fin_guarantee_money",
    "fin_guarantee_letters",
    "fin_guarantee_limits",
    "fin_gst_rules",
    "fin_gst_moves",
    "fin_gst_months",
    "fin_gst_challans",
    "fin_gst_self_invoices",
  ],
  mount(api, deps) {
    mount(api, deps);
    mountPayables(api, deps);
    mountCentres(api, deps);
    mountRetention(api, deps);
    mountBooks(api, deps);
    mountPayments(api, deps);
    mountPayrollPlant(api, deps);
    mountProtocol(api, deps);
    mountBudgetActual(api, deps);
    mountStock(api, deps);
    mountAssets(api, deps);
    mountReceivables(api, deps);
    mountGuarantees(api, deps);
    mountGst(api, deps);
  },
};
