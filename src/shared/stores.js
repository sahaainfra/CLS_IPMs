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
// The home of the module.
export const homePath = "/inv",
  storesReport = "inv.report.view",
  ageingView = "inv.ageing.view",
  // Pages of the next prompts. Their buttons show once the page is there.
  receiptsPath = "/inv/receipts",
  issuesPath = "/inv/issues",
  reorderPath = "/inv/reorder",
  requisitionsPath = "/inv/requisitions",
  transfersPath = "/inv/transfers",
  countsPath = "/inv/counts",
  ageingPath = "/inv/ageing",
  homeChips = [
    "All",
    "Today",
    "Waiting with me",
    "Waiting for photo",
    "In transit",
  ];
// A receipt against an order, a cash purchase, or material whose order is to
// come.
export const receiptKinds = {
  ORDER: "Order",
  CASH: "Cash purchase",
  AWAITED: "PO awaited",
};
// Days without a movement. Provisional until the stock ageing page has its
// settings.
export const slowDays = 90,
  idleDays = 365;
