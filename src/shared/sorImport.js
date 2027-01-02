// Names of the import of a schedule of rates that the server and the page share (ERP-362).
export const importFlag = "ff.mdm.p0651",
  importRight = "mdm.sor.import",
  importPath = "/admin/schedule-of-rates/import",
  importType = "application/octet-stream",
  mostBytes = 25 * 1024 * 1024,
  alertOption = "bd.rates.import_alert_pct";
// What a column of the sheet is.
export const columnKinds = {
  CODE: "Code",
  DESCRIPTION: "Description",
  UNIT: "Unit",
  RATE: "Rate",
  LABOUR: "Labour",
  MATERIAL: "Material",
  REGION: "Region rate",
  CHAPTER: "Chapter",
  QUANTITY: "Quantity",
  REMARKS: "Remarks",
  IGNORE: "Ignore",
};
// A sheet has one column of each of these; a region has one of its own.
export const onlyOnce = ["CODE", "DESCRIPTION", "UNIT", "RATE", "LABOUR", "MATERIAL", "CHAPTER", "QUANTITY", "REMARKS"];
// The units of the schedules as the company writes them, with the ways of the departments.
export const bookUnits = {
  cum: ["cum", "m3", "m³", "cu.m", "cu m", "cu.mt", "cubic metre", "cubic meter", "cub.m"],
  sqm: ["sqm", "m2", "m²", "sq.m", "sq m", "sq.mt", "sqmt", "square metre", "square meter"],
  rm: ["rm", "rmt", "r.m", "r.mt", "m", "metre", "meter", "mtr", "running metre", "running meter", "lin.m"],
  each: ["each", "no", "nos", "no.s", "number", "nr", "ea", "one no"],
  kg: ["kg", "kgs", "kilogram"],
  MT: ["mt", "t", "tonne", "tonnes", "ton", "metric tonne", "m.t"],
  quintal: ["quintal", "qtl", "qntl"],
  km: ["km", "kilometre", "kilometer"],
  point: ["point", "points", "pt"],
  set: ["set", "sets"],
  pair: ["pair", "pairs"],
  litre: ["litre", "liter", "ltr", "l"],
  hour: ["hour", "hours", "hr", "hrs"],
  day: ["day", "days"],
  job: ["job"],
  LS: ["ls", "l.s", "lump sum", "lumpsum"],
  hectare: ["hectare", "ha"],
  bag: ["bag", "bags"],
};
const plain = (u) => String(u ?? "").toLowerCase().replace(/^(per|1)\s+/, "").replace(/\s+/g, " ").replace(/\.+$/, "").trim(),
  known = new Map(Object.entries(bookUnits).flatMap(([unit, list]) => [unit.toLowerCase(), ...list].map((w) => [plain(w), unit])));
/** The unit of the company for the word of a book, or null. */
export const unitFor = (word) => known.get(plain(word)) ?? known.get(plain(word).replace(/[.\s]/g, "")) ?? null;
export const errorWords = {
  CODE: "No code",
  LONG_CODE: "The code is too long",
  DOUBLE: "The code stands twice",
  WORDS: "No description",
  LONG: "The description is too long",
  UNIT: "Unknown unit",
  NO_UNIT: "No unit",
  RATE: "The rate is not a number",
  PARTS: "Labour and material are more than the rate",
  QUANTITY: "The quantity is not a number",
};
export const warningWords = {
  ZERO: "Rate 0",
  SHORT: "The description is shorter than 10 letters",
  NO_RATE: "A unit without a rate",
  LEFT: "Words that belong to no item, left out",
};
export const changeKinds = { NEW: "New", CHANGED: "Changed", DELETED: "Deleted", SAME: "Unchanged" };
export const inputKinds = { LABOUR: "Labour", MATERIAL: "Material", MACHINERY: "Machinery", OTHER: "Other" };
