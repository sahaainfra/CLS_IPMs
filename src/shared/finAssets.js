// Fixed assets and their depreciation (ERP-179): the paths, the rights and the
// words, once for the server and the browser. No rate and no life stands here:
// they are dated masters of the company.
export const assetsPath = "/finance/assets",
  assetsFlag = "ff.fin.p2338",
  assetsView = "fin.asset.view",
  assetsCreate = "fin.asset.create",
  // Confirms the depreciation of a month.
  assetsConfirm = "fin.asset.confirm",
  // Says at the machine, by its QR tag, that it is there.
  assetsVerify = "fin.asset.verify",
  // The kind of approval paper, and the journal of a month.
  assetPaper = "FIN_ASSET",
  assetMonth = "FIN_ASSET_MONTH",
  registerOption = "fin.opt.dep_register",
  registerReport = "fin-depreciation-register",
  classKind = "ASSET_CLASS",
  blockKind = "TAX_BLOCK",
  openingKind = "TAX_OPENING";
export const assetTabs = [
  ["", "Register"],
  ["month", "Depreciation"],
  ["return", "Machine return"],
  ["tax", "Tax blocks"],
];
export const assetReportKeys = { [registerReport]: assetsView };
// The accounts that an asset needs beside those of its class. The accountant
// confirms them: 160013, 410005 and 560024 come with the first posting rules.
export const assetAccounts = {
  building: "110001",
  money: "160013",
  profit: "410005",
  loss: "560024",
  cgst: "240007",
  sgst: "240008",
  igst: "240009",
};
export const methods = {
  SLM: "Straight line (SLM)",
  WDV: "Written down value (WDV)",
};
export const paperKinds = {
  NEW: "New asset",
  COST: "Cost added",
  USE: "Put to use",
  MOVE: "Moved",
  OUT: "Sold, scrapped or lost",
};
export const origins = {
  BOOKS: "From the books",
  OPENING: "From the opening balances",
};
export const ways = { SALE: "Sale", SCRAP: "Scrap", LOSS: "Lost or destroyed" };
export const costParts = {
  PRICE: "Price",
  FREIGHT: "Freight",
  ERECTION: "Erection",
  DUTY: "Duties",
  OTHER: "Other cost",
};
export const assetStates = {
  WAITING: "Waiting for approval",
  BUILDING: "Being put together",
  ACTIVE: "In use",
  CLOSED: "Closed",
  DROPPED: "Not approved",
};
export const paperStates = {
  SUBMITTED: "Waiting for approval",
  RETURNED: "Sent back",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
};
export const rateWords = {
  true: "Confirmed by the accountant",
  false: "Demo rate, the accountant confirms",
};
/** The first and the last day of the financial year that starts in `year`. */
export const yearDays = (year) => [
  year + "-04-01",
  Number(year) + 1 + "-03-31",
];
export const yearOf = (day) =>
  Number(day.slice(0, 4)) - (day.slice(5) < "04-01" ? 1 : 0);
export const yearName = (year) =>
  year + "-" + String((Number(year) + 1) % 100).padStart(2, "0");
