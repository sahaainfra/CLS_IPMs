// Stores: the page of the stock counted before the ERP, and shared words.
export const openingPath = "/inv/opening-stock",
  openingFlag = "ff.inv.p1601",
  openingRight = "inv.opening.import",
  openingType = "INV_OPENING",
  openingMax = 500,
  storesHome = "inv.home.view",
  ledgerView = "inv.ledger.view";
export const storeKinds = {
  MAIN: "Main store",
  SITE: "Site store",
  FUEL: "Fuel tank",
  YARD: "Yard",
};
// The columns of the file, in the order of the template.
export const openingColumns = [
  ["item", "Item code"],
  ["quantity", "Quantity"],
  ["unit", "Unit"],
  ["rate", "Rate in rupees"],
  ["store", "Store", false],
  ["bin", "Bin", false],
  ["lastMovedOn", "Last movement date", false],
  ["madeOn", "Manufacture date", false],
  ["reduction", "Value reduction so far", false],
];
export const openingStates = {
  SUBMITTED: "Waiting for approval",
  RETURNED: "Sent back",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  APPROVED: "Posted to stock",
};
