// Stock in the books (ERP-178): the page, its tabs and the words, once for the
// server and the browser.
export const stockPath = "/finance/stock",
  stockFlag = "ff.fin.p2337",
  stockRight = "fin.stock.view",
  // While a project keeps material at its works, what is issued and not built in
  // yet is stock there. Otherwise an issue is use.
  siteStockOption = "inv.opt.site_stock";
// The accounts that hold the stock of the stores, and what was taken off it. An
// account that a category of items names in the finance set-up joins them.
export const stockAccounts = ["130001", "130002", "130004"],
  provisionAccounts = ["130005"];
export const stockTabs = [
  ["", "Valuation"],
  ["site", "Material at site"],
  ["use", "Reconciliation"],
  ["slow", "Slow stock"],
];
export const ledgerWords = {
  EQUAL: "Equal to the books",
  DIFFERENCE: "Different from the books",
  EMPTY: "Nothing in the books yet",
};
// Why a paper of the stock ledger and its entry in the books are not the same.
export const gapWords = {
  OPENING: "Opening stock without its entry in the books",
  WAITING: "Waits for its entry in the books",
  FAILED: "The entry failed",
  DAY: "In the books on another day",
  NO_ENTRY: "No entry in the books",
  NO_MOVE: "In the books without a move in Stores",
  AMOUNT: "The entry has another amount",
};
export const useWords = {
  WITHIN: "Within the limit",
  BEYOND: "Beyond the limit",
  NOT_KNOWN: "Not known yet",
  UNUSED: "Not used",
};
// Why there is no theoretical figure, by the keys of Stores.
export const noTheory = {
  NONE: "No norm is there for this use",
  PROGRESS: "No progress is recorded for this work",
  PRODUCTION: "No production is recorded",
  HOURS: "No hours are recorded",
};
