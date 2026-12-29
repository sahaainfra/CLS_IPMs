import { subHomeView, moneyView } from "./subcontracts.js";
// The reports of Subcontracts, once for the server and the browser.
export const comparisonReportKey = "ctr-budget-comparison";
export const dashboardReportKey = "ctr-sub-dashboard";
export const subReportKeys = {
  "client-vs-subcontract":"ctr.subbill.view",
  "ctr-measurement-abstract":"ctr.jms.view",
  "ctr-no-dues":"ctr.closure.view",
  "ctr-material-recon":"ctr.matrecon.view",
  [dashboardReportKey]: moneyView,
  [comparisonReportKey]: subHomeView,
};
