// The finance set-up pages, once for the menu, the server and the browser.
const coa = ["fin.coa.view", "ff.mdm.p0605"];
export const financePages = [
  ["accounts", "/finance/chart-of-accounts", "Chart of Accounts", ...coa],
  ["codes", "/finance/cost-codes", "Cost Heads and Cost Codes", ...coa],
  ["mapping", "/finance/category-mapping", "Item Category Mapping", ...coa],
  [
    "bankAccounts",
    "/finance/bank-accounts",
    "Company Bank Accounts",
    "fin.bank.view",
    "ff.fin.p2304",
  ],
  [
    "gst",
    "/finance/gst-settings",
    "GST Settings",
    "fin.gst_setting.view",
    "ff.fin.p2307",
  ],
  [
    "rules",
    "/finance/posting-rules",
    "Posting Rules",
    "fin.posting_rule.view",
    "ff.fin.p2302",
  ],
].map(([key, path, label, permission, flag]) => ({
  key,
  path,
  label,
  permission,
  flag,
}));
export const accountPath = "/finance/accounts/account";
