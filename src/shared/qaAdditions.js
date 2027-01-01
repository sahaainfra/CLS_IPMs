// The additions of Quality (ERP-111), each behind its own option: the QR label of a
// cube, the weather of a pour, the curing days, the quality file of an element, the
// inspections of the coming days and the monthly audit. Words and rules that the server
// and the pages share.
export const curingRecord = "qa.curing.record",
  // Only the Quality Manager.
  auditCreate = "qa.audit.create";
export const curingPath = "/qa/curing",
  elementsPath = "/qa/element-files",
  lookaheadPath = "/qa/lookahead",
  auditsPath = "/qa/audits";
// The option that each page belongs to. The menu leaves a page out where its option is
// off in every project of the person.
export const additionPages = {
  [curingPath]: "qa.opt.curing_log",
  [elementsPath]: "qa.opt.element_quality_file",
  [lookaheadPath]: "qa.opt.inspection_lookahead",
  [auditsPath]: "qa.opt.monthly_audit",
};
export const elementReport = "element-quality-file",
  auditReport = "quality-audit";
// ---------- QR labels ----------
// The label reads "qa_cube_labels:<id>", so that any scanner of the app opens it.
export const labelTable = "qa_cube_labels",
  cubesOfSet = 3;
/** @param {unknown} code the id of the label, or "" */
export const readCubeLabel = (code) => {
  const text = String(code ?? "").trim();
  return text.startsWith(labelTable + ":") ? text.slice(labelTable.length + 1) : "";
};
// The small printer takes one label a page, the sheet has 24 of them.
export const labelSizes = { a4: "A4 sheet", roll: "Label printer, 50 × 30 mm" };
// ---------- weather ----------
export const weatherSources = {
  FORECAST: "Forecast",
  MANUAL: "Entered by hand",
  SITE_LOG: "Weather of the site report",
};
export const weatherWarnings = { RAIN: "Rain", HOT: "Hot weather", COLD: "Cold weather" };
// What is done about a warning. All of them stand on the card; those of a warning that
// is there are needed for the pouring permission, or a reason.
export const weatherMeasures = {
  COVER: { text: "Cover sheets over the pour", for: ["RAIN", "COLD"] },
  JOINT: { text: "Pump able to stop at the planned joint", for: ["RAIN"] },
  RETARDER: { text: "Retarder or ice in the concrete", for: ["HOT"] },
  CURING: { text: "Curing ready at once", for: ["HOT", "COLD"] },
};
/** @param {string[]} warnings */
export const measuresFor = (warnings) =>
  Object.entries(weatherMeasures)
    .filter(([, m]) => m.for.some((w) => warnings.includes(w)))
    .map(([key]) => key);
/** The warnings of a reading, by the limits of the project.
 * @param {{rainPercent:number|null,leastMilli:number|null,mostMilli:number|null}} r
 * @param {{rain:number,hot:number,cold:number}} limits */
export const warningsOf = (r, limits) =>
  /** @type {(string|false)[]} */ ([
    r.rainPercent !== null && r.rainPercent >= limits.rain && "RAIN",
    r.mostMilli !== null && r.mostMilli > limits.hot * 1000 && "HOT",
    r.leastMilli !== null && r.leastMilli < limits.cold * 1000 && "COLD",
  ]).filter((x) => x !== false);
// ---------- curing ----------
export const curingMethods = {
  PONDING: "Ponding",
  HESSIAN: "Wet hessian",
  COMPOUND: "Curing compound",
};
export const cementKinds = { OPC: "OPC cement", PPC: "PPC or fly ash" };
export const curingStates = {
  RECORDED: "Recorded",
  MISSED: "Missed",
  TODAY: "Today",
  COMING: "Coming",
};
// ---------- the monthly audit ----------
// The day of the month until which the audit is made.
export const auditDueDay = 26;
// From this score on the work is Good.
export const auditGood = 80;
/** @param {number} bp hundredths of a per cent */
export const auditWord = (bp) => (bp >= auditGood * 100 ? "Good" : "Watch");
export const mostMarks = 10;
// The lines of the audit, each with 0 to 10 marks. work: also asked of the work of each
// subcontractor. An audit keeps the lines of the day it was begun.
export const auditLines = [
  { key: "SITE_ORDER", text: "Housekeeping at the work places", work: true },
  { key: "LAB_ORDER", text: "Housekeeping in the laboratory" },
  { key: "CEMENT", text: "Cement stored dry, the oldest used first", work: true },
  { key: "STEEL", text: "Steel stored off the ground, sorted by size", work: true },
  { key: "TANK", text: "Cube curing tank clean, every cube with its label" },
  { key: "CALIBRATION", text: "Laboratory machines within their calibration" },
  { key: "TEST_REGISTER", text: "Test registers up to date" },
  { key: "INSPECTION_REGISTER", text: "Registers of inspections and pours up to date" },
  { key: "DRAWINGS", text: "Only the latest drawings at the site", work: true },
  { key: "PPE", text: "Safety equipment for testing in use", work: true },
];
export const auditStates = { DRAFT: "Being made", FINAL: "Finished" };
export const findingKinds = {
  ACTION: "Corrective action",
  NCR: "NCR",
};
