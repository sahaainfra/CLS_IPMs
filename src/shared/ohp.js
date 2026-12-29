// Names of overheads and contractor's profit that the server and the pages share.
export const ohpFlag = "ff.bd.p0852",
  ohpPath = "/bd/settings/overheads-profit",
  ohpProfilePath = ohpPath + "/profile",
  ohpView = "bd.ohp.view",
  ohpEdit = "bd.ohp.edit",
  // The Estimation Manager types what a book uses, Accounts the year's figures.
  ohpNorms = "bd.ohp.norms",
  ohpBooks = "bd.ohp.books";
// The components of a profile, in the order a new profile starts with. The bank's
// commission on guarantees and the insurance of the works are site overheads.
export const componentKinds = [
  "HEAD_OFFICE",
  "SITE_OVERHEAD",
  "FINANCE",
  "CONTINGENCY",
  "PROFIT",
  "WATER",
];
// These may be worked out instead of typed: site overheads head by head in the
// costing of a tender, finance cost from the terms below.
export const workedKinds = ["SITE_OVERHEAD", "FINANCE"];
export const bases = {
  DIRECT: "Direct cost",
  RUNNING: "Cost with the lines above",
  BID: "Bid value",
};
export const bidTypes = {
  ITEM_RATE: "Item rate",
  PERCENTAGE: "Percentage",
  LUMP_SUM: "Lump sum",
  EPC: "EPC contract",
  HAM: "HAM contract",
};
export const clientKinds = {
  CENTRAL_GOVT: "Central government",
  STATE_GOVT: "State government",
  PSU: "Public sector company",
  PRIVATE: "Private client",
};
// Taxes are options of a profile. No rate stands in the program.
export const taxKinds = {
  LABOUR_CESS: "Labour welfare cess",
  GST: "GST",
  ROYALTY: "Royalty on materials",
  LOCAL_LEVY: "Other local levies",
};
export const taxWithPercent = ["LABOUR_CESS", "LOCAL_LEVY"];
export const treatments = {
  OPEN: "Not decided yet",
  IN_RATE: "In the rate",
  ADDED: "Added after the rate",
};
// A book may give overheads and profit as one percentage.
export const normKinds = [...componentKinds, "OVERHEAD_PROFIT"];
// The terms that make the finance cost: interest on money we wait for.
export const financeTerms = {
  interestMilli: ["Interest rate for a year", "%"],
  marginMilli: ["Margin money of EMD and guarantees", "%"],
  marginMonths: ["Held for", "months"],
  retentionMilli: ["Retention and security deposit", "%"],
  retentionMonths: ["Held for", "months"],
  paymentDays: ["From bill to payment", "days"],
};
export const profileStates = {
  DRAFT: "Draft",
  SUBMITTED: "In approval",
  RETURNED: "Sent back",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  RELEASED: "Released",
  LATER: "Starts later",
  SUPERSEDED: "Superseded",
};
