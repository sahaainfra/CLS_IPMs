import { coaView } from "./finance.js";
import { financePages } from "./financePages.js";
// The set-up reports, once for the server and the browser. The first page
// named gives the right and the flag of the data, besides those of the set-up.
export const setupReportsPath = "/finance/setup-reports";
const page = (key) => financePages.find((p) => p.key === key);
export const setupReports = [
  ["chart-of-accounts", "Chart of accounts", "accounts", ["ACCOUNT"]],
  ["dimension-rules", "Account dimension rules", "accounts", ["DIMENSIONS"]],
  [
    "cost-codes",
    "Cost heads and cost codes",
    "codes",
    ["COST_HEAD", "COST_CODE"],
  ],
  [
    "category-mapping",
    "Item category mapping",
    "mapping",
    ["CATEGORY_MAPPING"],
  ],
  ["wbs-mapping", "WBS to cost code mapping", "wbsMapping", []],
  ["tds-sections", "TDS sections and rates", "tdsSections", ["TDS_SECTION"]],
  ["gst-settings", "GST registrations and settings", "gst", ["GST_SETTING"]],
  ["bank-accounts", "Company bank accounts", "bankAccounts", ["BANK_ACCOUNT"]],
  [
    "currencies",
    "Currencies and exchange rates",
    "currencies",
    ["CURRENCY", "EXCHANGE_RATE"],
  ],
  ["payment-terms", "Payment terms", "terms", ["PAYMENT_TERM"]],
  ["financial-years", "Financial years", null, []],
  ["changes", "Finance master change register", null, []],
].map(([key, title, own, kinds]) => ({
  key,
  title,
  kinds,
  permission:
    key === "financial-years"
      ? "core.fy.view"
      : (page(own)?.permission ?? coaView),
  flag: page(own)?.flag ?? "ff.mdm.p0605",
  // The mapping of a project is a revision of its budget.
  chain: key === "wbs-mapping" ? "budget" : "finmaster",
}));
export const setupReportPermissions = Object.fromEntries(
  setupReports.map((r) => ["fin-" + r.key, r.permission]),
);
