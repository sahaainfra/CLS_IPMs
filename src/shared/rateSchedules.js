// Names of the rate schedules that the server and the pages share.
export const rateFlag = "ff.mdm.p0606",
  rateView = "mdm.analyse.view",
  rateEdit = "mdm.analyse.edit",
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
