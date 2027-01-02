// Names of the rate schedules that the server and the pages share.
export const rateFlag = "ff.mdm.p0606",
  rateView = "mdm.analyse.view",
  rateEdit = "mdm.analyse.edit",
  // The library of the schedules: its flag, and who drafts an edition, a slip or an index.
  libraryFlag = "ff.mdm.p0650",
  rateDraft = "mdm.rate.edit",
  libraryPath = "/admin/schedule-of-rates",
  bookPath = libraryPath + "/book",
  indexPath = libraryPath + "/cost-index",
  editionType = "SOR_EDITION",
  ownRateType = "OWN_RATE",
  profileType = "OH_PROFIT_PROFILE";
export const authorityKinds = {
  CENTRAL: "Central government",
  STATE: "State government",
  MILITARY: "Military",
  RAILWAY: "Railway",
  ROADS: "Roads",
  CLIENT: "Client",
  OTHER: "Other",
};
export const bookKinds = {
  SOR: "Schedule of rates (SOR)",
  SSR: "Standard Schedule of Rates (SSR)",
  DATA_BOOK: "Data book",
  BASIC_RATES: "Basic rates",
  CLIENT_SOR: "Client's schedule",
};
// The kinds of the lines of an overhead and profit profile.
export const profileKinds = {
  SITE_OVERHEAD: "Site overheads",
  HEAD_OFFICE: "Head office overheads",
  FINANCE: "Finance cost",
  PROFIT: "Contractor's profit",
  WATER: "Water and electricity",
  CESS: "Labour cess",
  TAX: "Tax",
  CONTINGENCY: "Contingency",
  INSURANCE: "Insurance",
  ESCALATION: "Escalation",
  OTHER: "Other",
  // Only a book gives these two as one percentage.
  OVERHEAD_PROFIT: "Overheads and profit together",
};
// How an item of a schedule is priced.
export const rateKinds = {
  RATE: "Rate",
  NOT_PRICED: "Heading without a rate",
  AS_PER_ANALYSIS: "As per its analysis",
};
// What can bring the rate of an older year forward; a tender chooses one.
export const escalations = {
  COST_INDEX: "Cost index of the authority",
  PRICE_INDEX: "Price index",
};
export const slipActions = { ADD: "Add", CHANGE: "Change", DELETE: "Delete" };
// The units of the schedules and of the estimates that mean the same.
const sameUnits = [
  ["m³", "m3", "cum", "cu.m", "cu m"],
  ["m²", "m2", "sqm", "sq.m", "sq m"],
  ["m", "rm", "rmt", "metre"],
  ["nos", "no", "each", "nr"],
  ["t", "mt", "tonne"],
];
const unitOf = (u) => {
  const word = String(u ?? "").trim().toLowerCase();
  return sameUnits.find((list) => list.includes(word))?.[0] ?? word;
};
export const sameUnit = (a, b) => unitOf(a) === unitOf(b);
// 112000 is 112 %.
export const indexText = (milli) => milli / 1000 + " %";
