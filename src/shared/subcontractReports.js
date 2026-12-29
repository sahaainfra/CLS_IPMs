import { subHomeView, moneyView } from "./subcontracts.js";
import { letterReportKey, statementReportKey } from "./subStatements.js";
// The reports of Subcontracts, once for the server and the browser.
export const comparisonReportKey = "ctr-budget-comparison";
export const dashboardReportKey = "ctr-sub-dashboard";
export const subReportKeys = {
  "client-vs-subcontract":"ctr.subbill.view",
  "ctr-measurement-abstract":"ctr.jms.view",
  "ctr-no-dues":"ctr.closure.view",
  "ctr-material-recon":"ctr.matrecon.view",
  "ctr-advance":"ctr.advance.view",
  "ctr-retention-release":"ctr.retention.view",
  [statementReportKey]: moneyView,
  [letterReportKey]: moneyView,
  [dashboardReportKey]: moneyView,
  [comparisonReportKey]: subHomeView,
};
