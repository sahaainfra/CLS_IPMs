// Basic rates by place, lead and lift: the words that the server and the pages share.
export const basicFlag = "ff.mdm.p0652",
  leadPath = "/admin/rate-library/lead-lift",
  rateLibraryPath = "/admin/rate-library";
// In the order of the lookup: the nearest place first.
export const rateLevels = {
  PROJECT: "Project",
  CITY: "City",
  STATE: "State",
  CENTRAL: "Central",
};
export const resourceKinds = {
  MATERIAL: "Materials",
  LABOUR: "Labour",
  MACHINERY: "Machinery",
};
// Where a rate comes from. A copied one is never chosen by hand.
export const rateBases = {
  MARKET_SURVEY: "Market survey",
  QUOTATION: "Supplier quotation",
  PURCHASE: "Purchase order",
  WAGE: "Wage rate",
  HIRE: "Hire agreement",
  COPIED: "Copied",
};
export const surveyQuotes = 3;
export const leadSources = { QUARRY: "Quarry", DEPOT: "Depot", PLANT: "Plant" };
export const includedBases = { BOOK: "Note of the book", COMPANY: "Company rule" };
export const carriageBases = { BOOK: "Carriage chapter of the book", TRANSPORT: "Our transport rates" };
export const liftBases = { FLOOR: "Floor", METRE: "Metre" };
// "Bhopal", "Madhya Pradesh" or "Central": the value of a place in a switch.
export const placeKey = (p) => [p.level, p.state ?? "", p.city ?? ""].join("|");
