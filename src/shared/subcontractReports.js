import { subHomeView, moneyView } from "./subcontracts.js";
import { subReport, subReports } from "./subReports.js";
import { letterReportKey, statementReportKey } from "./subStatements.js";
// The reports of Subcontracts, once for the server and the browser.
export const comparisonReportKey = "ctr-budget-comparison";
export const dashboardReportKey = "ctr-sub-dashboard";
export const subReportKeys = {
  ...Object.fromEntries(
    subReports
      // An order and a comparison sign their own paper in its print.
      .filter((r) => !["work-comparison", "work-order-print"].includes(r.key))
      .map((r) => [r.logKey, subReport]),
  ),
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
